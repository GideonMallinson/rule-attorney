import { useEffect, useState } from "react";

// Seconds with one decimal, e.g. 7.3.
export function formatSeconds(ms) {
  return (ms / 1000).toFixed(1);
}

// Live count of seconds since startedAt (a performance.now() timestamp).
// Hidden from screen readers: it sits inside the message list's live region,
// which would otherwise announce every tick.
export default function LoadingTimer({ startedAt }) {
  const [now, setNow] = useState(() => performance.now());

  useEffect(() => {
    const id = setInterval(() => setNow(performance.now()), 100);
    return () => clearInterval(id);
  }, []);

  return (
    <span className="elapsed-time" aria-hidden="true">
      Answering... {formatSeconds(Math.max(0, now - startedAt))}s
    </span>
  );
}
