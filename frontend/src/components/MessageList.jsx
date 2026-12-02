import { useEffect, useMemo, useRef } from "react";
import AnswerMarkdown, { CitationContext } from "./AnswerMarkdown.jsx";
import LoadingTimer, { formatSeconds } from "./LoadingTimer.jsx";
import DebugPanel from "./DebugPanel.jsx";

function WelcomeNote() {
  return (
    <section className="welcome" aria-labelledby="welcome-title">
      <h2 id="welcome-title">Welcome to Rule Attorney</h2>
      <p>
        Ask about the rules of the BOTW D6 and get an answer drawn straight
        from the rulebooks. Numbered markers in each answer link to
        the passages it used, so you can read the source yourself.
      </p>
      <h3>Tips for better answers:</h3>
      <ul>
        <li>
          Ask one question at a time. Focused questions find
          the right rules more reliably.
        </li>
        <li>
          Each question stands on its own. Rule Attorney
          doesn't remember earlier messages, so include any details it needs.
        </li>
        <li>
          Double-check uncertain answers. If a response hedges
          or seems unsure, open its sources or look the rule up in the
          rulebooks.
        </li>
      </ul>
    </section>
  );
}

export default function MessageList({
  messages,
  isLoading,
  loadingStartedAt,
  activeCitations,
  highlightIndex,
  onShowCitations,
}) {
  const bottomRef = useRef(null);

  // Keep the newest message (or the spinner) in view.
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, isLoading]);

  const citationContext = useMemo(
    () => ({ activeCitations, highlightIndex, onShowCitations }),
    [activeCitations, highlightIndex, onShowCitations]
  );

  return (
    <main className="message-list">
      <CitationContext.Provider value={citationContext}>
        <div className="message-column" aria-live="polite">
          {messages.length === 0 && !isLoading ? (
            <WelcomeNote />
          ) : (
            messages.map((m) => (
              <div key={m.id} className={`message message--${m.role}`}>
                <div
                  className={`message-bubble${m.isError ? " message-bubble--error" : ""}${m.markdown ? " message-bubble--markdown" : ""}`}
                >
                  {m.markdown ? (
                    <AnswerMarkdown markdown={m.markdown} citations={m.citations} />
                  ) : (
                    m.content
                  )}
                </div>

                {(m.citations?.length > 0 || m.elapsedMs != null) && (
                  <div className="message-meta">
                    {m.citations?.length > 0 && (
                      <button
                        type="button"
                        className="sources-button"
                        aria-pressed={activeCitations === m.citations}
                        onClick={() => onShowCitations(m.citations)}
                      >
                        View {m.citations.length} source
                        {m.citations.length === 1 ? "" : "s"}
                      </button>
                    )}
                    {m.elapsedMs != null && (
                      <span className="elapsed-time">
                        {m.isError ? "Failed after" : "Question answered in"}{" "}
                        {formatSeconds(m.elapsedMs)}s
                      </span>
                    )}
                  </div>
                )}

                {m.debug && <DebugPanel debug={m.debug} />}
              </div>
            ))
          )}

          {isLoading && (
            <div className="message message--assistant">
              <div className="message-bubble message-bubble--loading">
                <span className="spinner" aria-hidden="true" />
                Searching the rulebooks…
              </div>
              {loadingStartedAt != null && (
                <div className="message-meta">
                  <LoadingTimer startedAt={loadingStartedAt} />
                </div>
              )}
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </CitationContext.Provider>
    </main>
  );
}
