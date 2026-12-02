import { useCallback, useState } from "react";
import MessageList from "./components/MessageList.jsx";
import ChatInput from "./components/ChatInput.jsx";
import CitationDrawer from "./components/CitationDrawer.jsx";
import { askQuestion } from "./api.js";
import { linkCitations } from "./citations.js";

export default function App() {
  // Conversation history. Each message:
  //   { id, role: "user" | "assistant", content,
  //     citations?: [{ source, section, snippet }],  // only sources the answer cites
  //     markdown?: string,  // content with [n] markers as #cite-n links, for rendering
  //     debug?: { queries, chunks } | null,  // retrieval details, if the backend sends them
  //     isError?: boolean,
  //     elapsedMs?: number }  // assistant only: how long the request took
  const [messages, setMessages] = useState([]);

  // True while waiting for FastAPI to answer; shows the spinner and blocks sending.
  const [isLoading, setIsLoading] = useState(false);

  // performance.now() when the current request started, for the loading timer.
  const [loadingStartedAt, setLoadingStartedAt] = useState(null);

  // Citations shown in the drawer. The drawer is open whenever this is non-empty.
  const [activeCitations, setActiveCitations] = useState([]);

  // Which citation in the drawer to highlight: { index } (0-based) or null.
  // A new object on every click, so clicking the same marker again re-highlights it.
  const [highlight, setHighlight] = useState(null);

  async function handleSend(question) {
    if (isLoading) return;

    setMessages((prev) => [
      ...prev,
      { id: crypto.randomUUID(), role: "user", content: question },
    ]);
    const startedAt = performance.now();
    setLoadingStartedAt(startedAt);
    setIsLoading(true);

    try {
      const { answer, citations = [], debug = null } = await askQuestion(question);
      const elapsedMs = performance.now() - startedAt;
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: answer,
          citations,
          markdown: linkCitations(answer, citations.length),
          debug,
          elapsedMs,
        },
      ]);
    } catch (err) {
      const elapsedMs = performance.now() - startedAt;
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: err.message,
          isError: true,
          elapsedMs,
        },
      ]);
    } finally {
      setIsLoading(false);
      setLoadingStartedAt(null);
    }
  }

  // Open the drawer on a message's citations, optionally highlighting one.
  const showCitations = useCallback((citations, index = null) => {
    setActiveCitations(citations);
    setHighlight(index === null ? null : { index });
  }, []);

  const closeDrawer = useCallback(() => {
    setActiveCitations([]);
    setHighlight(null);
  }, []);

  return (
    <div className="app">
      <header className="app-header">
        <h1>Rule Attorney</h1>
        <p>Ask anything about the rulebooks.</p>
      </header>

      <MessageList
        messages={messages}
        isLoading={isLoading}
        loadingStartedAt={loadingStartedAt}
        activeCitations={activeCitations}
        highlightIndex={highlight?.index ?? null}
        onShowCitations={showCitations}
      />

      <ChatInput onSend={handleSend} disabled={isLoading} />

      <CitationDrawer
        citations={activeCitations}
        highlight={highlight}
        onClose={closeDrawer}
      />
    </div>
  );
}
