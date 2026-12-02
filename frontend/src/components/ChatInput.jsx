import { useRef, useState } from "react";

const MAX_TEXTAREA_HEIGHT = 200; // px; beyond this the textarea scrolls

export default function ChatInput({ onSend, disabled = false }) {
  const [text, setText] = useState("");
  const textareaRef = useRef(null);

  function resize() {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_TEXTAREA_HEIGHT)}px`;
  }

  function submit() {
    const trimmed = text.trim();
    if (!trimmed || disabled) return;
    onSend(trimmed);
    setText("");
    requestAnimationFrame(resize);
  }

  function handleKeyDown(e) {
    // Enter sends; Shift+Enter inserts a newline.
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  }

  return (
    <footer className="input-bar">
      <form
        className="input-form"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <textarea
          ref={textareaRef}
          className="input-textarea"
          rows={1}
          placeholder="Ask a rules question…"
          aria-label="Ask a rules question"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            resize();
          }}
          onKeyDown={handleKeyDown}
          // Stays editable while loading so focus isn't lost; submit() blocks sending.
        />
        <button
          type="submit"
          className="send-button"
          disabled={disabled || !text.trim()}
        >
          Send
        </button>
      </form>
    </footer>
  );
}
