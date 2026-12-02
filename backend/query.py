"""Run test queries against the rulebooks collection built by ingest.py.

Usage (from backend/, with the venv active):
    python query.py                          # interactive prompt
    python query.py "how do wounds heal?"    # one query, then exit
    python query.py -n 3 --full "..."        # top 3 results, full chunk text
"""

import argparse
from pathlib import Path

import chromadb
from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent
CHROMA_DIR = BACKEND_DIR / "chroma_db"
COLLECTION_NAME = "rulebooks"
PREVIEW_CHARS = 300


def show_results(collection, question: str, n_results: int, full: bool) -> None:
    results = collection.query(query_texts=[question], n_results=n_results)
    for rank, (text, metadata, distance) in enumerate(
        zip(results["documents"][0], results["metadatas"][0], results["distances"][0]),
        start=1,
    ):
        print(f"\n[{rank}] distance {distance:.3f}  {metadata['source']}")
        print(f"    {metadata['section']}")
        if not full and len(text) > PREVIEW_CHARS:
            text = text[:PREVIEW_CHARS].rstrip() + "..."
        print("    " + text.replace("\n", "\n    "))
    print()


def main() -> None:
    parser = argparse.ArgumentParser(description="Query the rulebooks collection.")
    parser.add_argument("question", nargs="*", help="question to ask (omit for interactive mode)")
    parser.add_argument("-n", type=int, default=5, help="number of results (default 5)")
    parser.add_argument("--full", action="store_true", help="print full chunk text")
    args = parser.parse_args()

    load_dotenv(BACKEND_DIR / ".env")
    collection = chromadb.PersistentClient(path=str(CHROMA_DIR)).get_collection(COLLECTION_NAME)

    if args.question:
        show_results(collection, " ".join(args.question), args.n, args.full)
        return

    print(f"{collection.count()} chunks loaded. Type a question, or press Enter to quit.")
    while question := input("> ").strip():
        show_results(collection, question, args.n, args.full)


if __name__ == "__main__":
    main()
