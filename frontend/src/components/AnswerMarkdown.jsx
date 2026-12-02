import { createContext, memo, useContext, useMemo } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { citeNumber, displayName } from "../citations.js";

/**
 * Which citation is highlighted and how to open the drawer. Provided by
 * MessageList. Chips read it from context so a highlight change re-renders
 * only the chips, not the parsed Markdown.
 */
export const CitationContext = createContext({
  activeCitations: null,
  highlightIndex: null,
  onShowCitations: () => {},
});

/** Markdown overrides shared by answers and citation excerpts. */
export const baseComponents = {
  // External links open in a new tab.
  a({ href, children }) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    );
  },
  // Wide tables scroll sideways instead of overflowing their container.
  table({ children }) {
    return (
      <div className="md-table-wrap">
        <table>{children}</table>
      </div>
    );
  },
};

function CiteChip({ n, citations }) {
  const { activeCitations, highlightIndex, onShowCitations } = useContext(CitationContext);
  const citation = citations[n - 1];
  const isActive = activeCitations === citations && highlightIndex === n - 1;

  return (
    <button
      type="button"
      className={`cite-chip${isActive ? " is-active" : ""}`}
      title={`${displayName(citation.source)}${citation.section ? ` — ${citation.section}` : ""}`}
      aria-label={`Source ${n}: ${displayName(citation.source)}`}
      onClick={() => onShowCitations(citations, n - 1)}
    >
      {n}
    </button>
  );
}

/**
 * Renders an assistant answer as Markdown (GitHub-flavoured: tables, lists,
 * strikethrough). `markdown` already has its [n] markers turned into
 * #cite-n links by linkCitations(). Raw HTML in the answer is not rendered.
 * Memoised, so each answer is parsed once.
 */
const AnswerMarkdown = memo(function AnswerMarkdown({ markdown, citations }) {
  const components = useMemo(
    () => ({
      ...baseComponents,
      a(props) {
        const n = citeNumber(props.href);
        if (n !== null && citations[n - 1]) {
          return <CiteChip n={n} citations={citations} />;
        }
        return baseComponents.a(props);
      },
    }),
    [citations]
  );

  return (
    <div className="markdown">
      <Markdown remarkPlugins={[remarkGfm]} components={components}>
        {markdown}
      </Markdown>
    </div>
  );
});

export default AnswerMarkdown;
