// Debugging view of retrieval for one answer: the search queries and every
// chunk retrieved, closest first. Built from native <details> elements, so it
// needs no state and chunk text stays collapsed until opened.

function statusOf(chunk) {
  if (chunk.citation_number != null) {
    return { label: `Cited [${chunk.citation_number}]`, kind: "cited" };
  }
  if (chunk.excerpt_number != null) {
    return { label: `Sent as excerpt ${chunk.excerpt_number}, not cited`, kind: "sent" };
  }
  return { label: "Not sent to model", kind: "dropped" };
}

export default function DebugPanel({ debug }) {
  const { queries, chunks } = debug;
  const sent = chunks.filter((c) => c.excerpt_number != null).length;
  const cited = chunks.filter((c) => c.citation_number != null).length;

  return (
    <details className="debug-panel">
      <summary>
        Debug: {queries.length} {queries.length === 1 ? "query" : "queries"} ·{" "}
        {chunks.length} retrieved · {sent} sent · {cited} cited
      </summary>

      <h4>Search queries</h4>
      <ol className="debug-queries">
        {queries.map((q, i) => (
          <li key={i}>
            {q}
            {i === 0 && <span className="debug-tag">original</span>}
          </li>
        ))}
      </ol>

      <h4>Retrieved chunks (closest first)</h4>
      <ol className="debug-chunks">
        {chunks.map((c, i) => {
          const status = statusOf(c);
          return (
            <li key={i} className={`debug-chunk debug-chunk--${status.kind}`}>
              <div className="debug-chunk-head">
                <span className="debug-distance">{c.distance.toFixed(3)}</span>
                <span className={`debug-status debug-status--${status.kind}`}>{status.label}</span>
                <span className="debug-found-by">
                  found by Q{c.found_by.map((q) => q + 1).join(", Q")}
                </span>
              </div>
              <div className="debug-location">
                {c.source}
                {c.section && <> › {c.section}</>}
              </div>
              <details className="debug-text">
                <summary>Show chunk text</summary>
                <pre>{c.snippet}</pre>
              </details>
            </li>
          );
        })}
      </ol>
    </details>
  );
}
