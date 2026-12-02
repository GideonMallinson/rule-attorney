// Inline citation markers written by the backend: [1], [2, 5].
// Not followed by "(" so existing Markdown links like [1](url) are left alone.
const MARKER_RE = /[ \t]*\[(\d+(?:\s*,\s*\d+)*)\](?!\()/g;

export const CITE_HREF_PREFIX = "#cite-";

/**
 * Turn [n] citation markers into Markdown links the renderer shows as chips.
 * Runs once per answer (when it arrives).
 *
 *   linkCitations("Jump [1]. Climb [1, 2].", 2)
 *   -> "Jump[1](#cite-1). Climb[1](#cite-1)[2](#cite-2)."
 *
 * Marker n refers to citations[n - 1]. Numbers outside 1..count are dropped;
 * a marker with no valid numbers is left as plain text. The space before a
 * marker is dropped because the chip has its own spacing.
 */
export function linkCitations(text, count) {
  return text.replace(MARKER_RE, (marker, nums) => {
    const refs = nums
      .split(",")
      .map((n) => Number(n.trim()))
      .filter((n) => n >= 1 && n <= count);
    if (refs.length === 0) return marker;
    return refs.map((n) => `[${n}](${CITE_HREF_PREFIX}${n})`).join("");
  });
}

/** "#cite-3" -> 3, anything else -> null */
export function citeNumber(href) {
  if (!href?.startsWith(CITE_HREF_PREFIX)) return null;
  const n = Number(href.slice(CITE_HREF_PREFIX.length));
  return Number.isInteger(n) ? n : null;
}

/** "General Rules.docx" -> "General Rules" */
export function displayName(source) {
  return source.replace(/\.docx$/i, "");
}
