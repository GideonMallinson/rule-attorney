// Base URL of the FastAPI backend. Override with VITE_API_URL in frontend/.env.local.
const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

/**
 * Ask the backend a rules question.
 * Resolves to { answer: string, citations: [{ source, section, snippet }],
 *   debug: { queries, chunks } | null }  (debug only when enabled in rule_attorney.conf).
 * Throws an Error with a readable message on network or HTTP failure.
 */
export async function askQuestion(question) {
  let res;
  try {
    res = await fetch(`${API_URL}/api/query`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    });
  } catch {
    throw new Error(
      `Could not reach the server at ${API_URL}. Is uvicorn running?`
    );
  }

  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`;
    try {
      const body = await res.json();
      if (typeof body.detail === "string") detail = body.detail;
    } catch {
      // Non-JSON error body; keep the status text.
    }
    throw new Error(`The server returned an error: ${detail}`);
  }

  return res.json();
}
