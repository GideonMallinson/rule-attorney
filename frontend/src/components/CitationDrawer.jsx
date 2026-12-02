import { memo, useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { displayName } from "../citations.js";
import { baseComponents } from "./AnswerMarkdown.jsx";

/** A rulebook excerpt rendered as Markdown. Memoised, so it is parsed once. */
const SnippetMarkdown = memo(function SnippetMarkdown({ text }) {
  return (
    <Markdown remarkPlugins={[remarkGfm]} components={baseComponents}>
      {text}
    </Markdown>
  );
});

function CitationCard({ number, citation, highlight }) {
  // Collapsed by default: only the rulebook name and section path show. The
  // excerpt is rendered (and its Markdown parsed) only once the toggle button
  // expands it. Highlighting a card from a citation chip scrolls to it but
  // leaves it collapsed.
  const [expanded, setExpanded] = useState(false);
  const cardRef = useRef(null);
  const isHighlighted = highlight !== null;

  // When this card is highlighted (including re-clicks of the same marker):
  // scroll it into view and flash it.
  useEffect(() => {
    if (!highlight) return;
    const el = cardRef.current;
    if (!el) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    if (!reduceMotion) {
      el.animate(
        [{ boxShadow: "0 0 0 4px var(--accent)" }, { boxShadow: "0 0 0 0 transparent" }],
        { duration: 900, easing: "ease-out" }
      );
    }
  }, [highlight]);

  const bodyId = `citation-body-${number}`;

  return (
    <li
      ref={cardRef}
      className={`citation-card${isHighlighted ? " is-highlighted" : ""}`}
      aria-current={isHighlighted ? "true" : undefined}
    >
      <div className="citation-header">
        <span className="citation-index">{number}</span>
        <div className="citation-meta">
          <span className="citation-source" title={citation.source}>
            {displayName(citation.source)}
          </span>
          {citation.section && (
            <span className="citation-section" title={citation.section}>
              {citation.section}
            </span>
          )}
        </div>
      </div>
      {expanded && (
        <div id={bodyId} className="markdown citation-snippet">
          <SnippetMarkdown text={citation.snippet} />
        </div>
      )}
      <button
        type="button"
        className="citation-toggle"
        aria-expanded={expanded}
        aria-controls={expanded ? bodyId : undefined}
        onClick={() => setExpanded((e) => !e)}
      >
        {expanded ? "Hide excerpt" : "Show excerpt"}
      </button>
    </li>
  );
}

/**
 * Side drawer listing the rulebook excerpts an answer cites.
 * Open whenever `citations` is non-empty; `onClose` should clear them.
 * `highlight` is { index } (0-based) for the citation to highlight, or null.
 */
export default function CitationDrawer({ citations, highlight, onClose }) {
  const isOpen = citations.length > 0;
  const closeButtonRef = useRef(null);
  const returnFocusRef = useRef(null);

  // Keep showing the last citations while the drawer slides closed. listKey
  // changes when a different answer's citations are shown, so cards remount
  // and their expanded state resets.
  const [shown, setShown] = useState(citations);
  const [listKey, setListKey] = useState(0);
  if (isOpen && shown !== citations) {
    setShown(citations);
    setListKey((k) => k + 1);
  }

  // On open: remember what had focus and move focus into the drawer.
  // On close: give focus back.
  useEffect(() => {
    if (!isOpen) return;
    returnFocusRef.current = document.activeElement;
    closeButtonRef.current?.focus({ preventScroll: true });
    return () => returnFocusRef.current?.focus?.({ preventScroll: true });
  }, [isOpen]);

  // Escape closes the drawer.
  useEffect(() => {
    if (!isOpen) return;
    function onKeyDown(e) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  return (
    <>
      <div
        className={`drawer-backdrop${isOpen ? " is-open" : ""}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className={`citation-drawer${isOpen ? " is-open" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="citation-drawer-title"
        aria-hidden={!isOpen}
        inert={!isOpen}
      >
        <div className="drawer-header">
          <h2 id="citation-drawer-title">Sources</h2>
          <button
            ref={closeButtonRef}
            type="button"
            className="drawer-close"
            aria-label="Close sources"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <p className="drawer-subtitle">
          Rulebook excerpts cited in this answer. Numbers match the markers in the text.
        </p>
        <ol key={listKey} className="citation-list">
          {shown.map((c, i) => (
            <CitationCard
              key={i}
              number={i + 1}
              citation={c}
              highlight={highlight?.index === i ? highlight : null}
            />
          ))}
        </ol>
      </aside>
    </>
  );
}
