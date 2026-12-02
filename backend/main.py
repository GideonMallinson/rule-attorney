"""Rule Attorney API: answers rules questions from the rulebooks in ChromaDB.

Run from backend/ with the venv active:
    uvicorn main:app --reload
"""

import json
import logging
import os
import re
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from pathlib import Path

import chromadb
import openai
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from config import load_settings

# All settings (models, retrieval sizes, prompts, CORS origins) come from
# rule_attorney.conf. Clients cannot override them.
settings = load_settings()

BACKEND_DIR = Path(__file__).resolve().parent
CHROMA_DIR = BACKEND_DIR / "chroma_db"
COLLECTION_NAME = "rulebooks"

# Uvicorn's logger, so messages show up in the backend console.
logger = logging.getLogger("uvicorn.error")


def check_openai(client: openai.OpenAI, models: list[str]) -> None:
    """Fail at startup on a rejected API key or unknown model, not on the first question.

    A network problem or a key without permission to list models only logs a
    warning, so the server can still start.
    """
    for model in models:
        try:
            client.with_options(timeout=10, max_retries=1).models.retrieve(model)
        except openai.AuthenticationError as exc:
            raise RuntimeError(
                "OpenAI rejected the API key (invalid or expired). Put a working key in "
                f"backend/.env as OPENAI_API_KEY=sk-... and restart. OpenAI said: {exc.message}"
            ) from None
        except openai.NotFoundError:
            raise RuntimeError(
                f"OpenAI model {model!r} was not found. Check the model names in rule_attorney.conf."
            ) from None
        except openai.OpenAIError as exc:
            logger.warning("Could not verify the OpenAI API key at startup, continuing: %r", exc)
            return
    logger.info("OpenAI API key OK; models available: %s", ", ".join(models))


@asynccontextmanager
async def lifespan(app: FastAPI):
    load_dotenv(BACKEND_DIR / ".env")  # OPENAI_API_KEY must be set before querying
    if not os.environ.get("OPENAI_API_KEY"):
        raise RuntimeError(
            "OPENAI_API_KEY is not set. Add it to backend/.env (OPENAI_API_KEY=sk-...) "
            "or to the environment, then restart."
        )
    # The collection stores its own embedding function (text-embedding-3-small),
    # so query_texts are embedded with the same model used at ingestion.
    app.state.collection = chromadb.PersistentClient(path=str(CHROMA_DIR)).get_collection(
        COLLECTION_NAME
    )
    client = openai.OpenAI()
    models = [settings.answer_model]
    if settings.expansion_enabled:
        models.append(settings.expansion_model)
    if embedding_model := (app.state.collection.metadata or {}).get("embedding_model"):
        models.append(embedding_model)
    check_openai(client, list(dict.fromkeys(models)))
    app.state.openai = client
    yield


app = FastAPI(title="Rule Attorney API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)


class QueryRequest(BaseModel):
    question: str = Field(min_length=1, description="The user's rules question.")


class Citation(BaseModel):
    source: str = Field(description="File name of the source rulebook.")
    section: str = Field(description='Heading path, e.g. "Combat > Attacks". May be empty.')
    snippet: str = Field(description="Chunk text retrieved from ChromaDB (Markdown, <u> tags removed).")


class RetrievedChunk(BaseModel):
    source: str
    section: str
    snippet: str = Field(description="Full chunk text (<u> tags removed).")
    distance: float = Field(description="Smallest cosine distance over all queries that found it.")
    found_by: list[int] = Field(description="0-based indexes into debug.queries that returned this chunk.")
    excerpt_number: int | None = Field(
        description="Its [n] in the prompt sent to the model, or null if it was dropped "
        "by max_distance / max_context_chunks."
    )
    citation_number: int | None = Field(
        description="Its [n] in the final answer (citations[n - 1]), or null if not cited."
    )


class DebugInfo(BaseModel):
    queries: list[str] = Field(description="Search queries; queries[0] is the original question.")
    chunks: list[RetrievedChunk] = Field(description="Every merged chunk, closest first.")


class QueryResponse(BaseModel):
    answer: str = Field(
        description="Answer text with inline markers like [1] or [1, 3]. "
        "Marker n refers to citations[n - 1]."
    )
    citations: list[Citation] = Field(
        description="Only the excerpts cited in the answer, in order of first citation."
    )
    debug: DebugInfo | None = Field(
        default=None,
        description="Retrieval details; present only when [debug] include_retrieved_chunks is on.",
    )


@dataclass
class Hit:
    """One chunk after merging the results of all search queries."""

    distance: float
    text: str
    meta: dict
    found_by: set[int] = field(default_factory=set)


# Inline citation markers: [1], [2, 5], [3,4]. Group 1 keeps the whitespace before
# the marker so it can be dropped along with an invalid marker.
CITATION_RE = re.compile(r"(\s*)\[(\d+(?:\s*,\s*\d+)*)\]")
# Formatting left in some headings by the .docx conversion: <u>...</u>, **bold**.
HEADING_MARKUP_RE = re.compile(r"<[^>]+>|\*\*|__")
# Underline tags in chunk text. Only <u> is removed: chunks also contain literal
# placeholders such as "<weapon>" that must stay visible.
UNDERLINE_TAG_RE = re.compile(r"</?u>", re.IGNORECASE)


def renumber_citations(answer: str, num_excerpts: int) -> tuple[str, list[int]]:
    """Keep only the excerpts the answer cites and renumber them 1..k.

    Returns the rewritten answer and the cited excerpts' original 1-based
    numbers, in order of first citation. Markers that point at no excerpt are
    removed.
    """
    order: list[int] = []
    for match in CITATION_RE.finditer(answer):
        for num in match.group(2).split(","):
            n = int(num)
            if 1 <= n <= num_excerpts and n not in order:
                order.append(n)
    new_number = {old: new for new, old in enumerate(order, start=1)}

    def rewrite(match: re.Match) -> str:
        nums = sorted({new_number[int(n)] for n in match.group(2).split(",") if int(n) in new_number})
        if not nums:
            return ""
        return f"{match.group(1)}[{', '.join(map(str, nums))}]"

    return CITATION_RE.sub(rewrite, answer), order


def expand_query(client: openai.OpenAI, question: str) -> list[str]:
    """Ask the model for extra search queries. Returns [] if anything goes wrong."""
    prompt = settings.expansion_prompt.replace("{num_queries}", str(settings.expansion_num_queries))
    try:
        completion = client.with_options(
            timeout=settings.expansion_timeout_seconds, max_retries=0
        ).chat.completions.create(
            model=settings.expansion_model,
            messages=[
                {"role": "system", "content": prompt},
                {"role": "user", "content": question},
            ],
            response_format={"type": "json_object"},
            max_tokens=settings.expansion_max_tokens,
            temperature=0,
        )
        queries = json.loads(completion.choices[0].message.content or "")["queries"]
    except (openai.OpenAIError, ValueError, KeyError, TypeError) as exc:
        logger.warning("Query expansion failed, using the original question only: %r", exc)
        return []
    if not isinstance(queries, list):
        logger.warning("Query expansion returned %r instead of a list; ignoring it.", queries)
        return []

    expanded: list[str] = []
    seen = {question.casefold()}
    for q in queries:
        if isinstance(q, str) and q.strip() and q.strip().casefold() not in seen:
            seen.add(q.strip().casefold())
            expanded.append(q.strip())
    return expanded[: settings.expansion_num_queries]


def retrieve(collection, queries: list[str]) -> tuple[list[Hit], list[Hit]]:
    """Search every query, merge the results and pick the chunks to use.

    Returns (all_hits, used): every unique chunk found, closest first, and the
    subset sent to the model. A chunk found by several queries keeps its
    smallest distance. `used` is cut off at max_distance (keeping at least
    min_context_chunks) and capped at max_context_chunks.
    """
    results = collection.query(
        query_texts=queries,
        n_results=settings.n_results,
        include=["documents", "metadatas", "distances"],
    )
    hits: dict[str, Hit] = {}
    for query_index, (ids, docs, metas, dists) in enumerate(
        zip(results["ids"], results["documents"], results["metadatas"], results["distances"])
    ):
        for chunk_id, doc, meta, dist in zip(ids, docs, metas, dists):
            hit = hits.setdefault(chunk_id, Hit(dist, doc, meta or {}))
            hit.distance = min(hit.distance, dist)
            hit.found_by.add(query_index)

    all_hits = sorted(hits.values(), key=lambda h: h.distance)
    used = all_hits
    if settings.max_distance is not None:
        used = [
            h for i, h in enumerate(used)
            if h.distance <= settings.max_distance or i < settings.min_context_chunks
        ]
    used = used[: settings.max_context_chunks]
    logger.info(
        "Retrieved %d unique chunks from %d queries, using %d (distances %s)",
        len(all_hits), len(queries), len(used), ", ".join(f"{h.distance:.3f}" for h in used),
    )
    return all_hits, used


def build_debug_info(
    queries: list[str], all_hits: list[Hit], used: list[Hit], cited: list[int]
) -> DebugInfo:
    excerpt_number = {id(h): n for n, h in enumerate(used, start=1)}
    citation_number = {old: new for new, old in enumerate(cited, start=1)}
    chunks = []
    for h in all_hits:
        excerpt = excerpt_number.get(id(h))
        chunks.append(
            RetrievedChunk(
                source=h.meta.get("source", "unknown"),
                section=HEADING_MARKUP_RE.sub("", h.meta.get("section", "")),
                snippet=UNDERLINE_TAG_RE.sub("", h.text),
                distance=round(h.distance, 4),
                found_by=sorted(h.found_by),
                excerpt_number=excerpt,
                citation_number=citation_number.get(excerpt) if excerpt else None,
            )
        )
    return DebugInfo(queries=queries, chunks=chunks)


def build_context(documents: list[str], metadatas: list[dict]) -> str:
    blocks = []
    for i, (text, meta) in enumerate(zip(documents, metadatas), start=1):
        header = f"[{i}] Source: {meta.get('source', 'unknown')}"
        if meta.get("section"):
            header += f" | Section: {meta['section']}"
        blocks.append(f"{header}\n{text}")
    return "\n\n---\n\n".join(blocks)


@app.get("/")
def root():
    return {"message": "Rule Attorney API is running"}


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/api/query", response_model=QueryResponse)
def query(body: QueryRequest, request: Request) -> QueryResponse:
    question = body.question.strip()
    if not question:
        raise HTTPException(status_code=422, detail="Question must not be blank.")
    if len(question) > settings.max_question_chars:
        raise HTTPException(
            status_code=422,
            detail=f"Question is too long ({len(question):,} characters). "
            f"Please keep it under {settings.max_question_chars:,}.",
        )

    client: openai.OpenAI = request.app.state.openai

    # 1. Rewrite the question into extra search queries (the original is always searched).
    queries = [question]
    if settings.expansion_enabled:
        extra = expand_query(client, question)
        logger.info("Search queries: %s", [question, *extra])
        queries += extra

    # 2. Embed the queries with text-embedding-3-small, retrieve and merge the top chunks.
    try:
        all_hits, used = retrieve(request.app.state.collection, queries)
    except Exception as exc:
        # Full details go to the backend console only; the client gets a plain message.
        logger.exception("Retrieval failed")
        raise HTTPException(
            status_code=502,
            detail="Could not search the rulebooks. The backend console has the details.",
        ) from exc
    documents = [h.text for h in used]
    metadatas = [h.meta for h in used]

    # 3. Build the system prompt from the retrieved chunks.
    # str.replace (not .format) so braces elsewhere in the prompt are safe.
    system_prompt = settings.system_prompt.replace("{context}", build_context(documents, metadatas))

    # 4. Generate the answer.
    extra_args = {}
    if settings.answer_temperature is not None:
        extra_args["temperature"] = settings.answer_temperature
    try:
        completion = client.chat.completions.create(
            model=settings.answer_model,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": question},
            ],
            **extra_args,
        )
    except openai.OpenAIError as exc:
        logger.exception("Answer generation failed")
        raise HTTPException(
            status_code=502,
            detail="Could not write an answer. The backend console has the details.",
        ) from exc
    answer = completion.choices[0].message.content or ""

    # 5. Keep only the excerpts the answer cites, renumbered to match the markers.
    answer, cited = renumber_citations(answer, len(documents))
    citations = [
        Citation(
            source=metadatas[n - 1].get("source", "unknown"),
            section=HEADING_MARKUP_RE.sub("", metadatas[n - 1].get("section", "")),
            snippet=UNDERLINE_TAG_RE.sub("", documents[n - 1]),
        )
        for n in cited
    ]
    debug = build_debug_info(queries, all_hits, used, cited) if settings.debug_include_chunks else None
    return QueryResponse(answer=answer, citations=citations, debug=debug)
