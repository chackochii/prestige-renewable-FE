// Runs `refresh` every `intervalMs` while the page is on screen, and once more
// when the person comes back to the tab after missing a refresh. Nothing runs
// while the tab is hidden, so a board left open in a background tab costs the
// server nothing.
//
//   useAutoRefresh(() => load({ quiet: true }), { intervalMs: 60000 });

import { useEffect, useRef } from "react";

export function useAutoRefresh(refresh, { intervalMs = 60000, enabled = true } = {}) {
  const latest = useRef(refresh);
  useEffect(() => {
    latest.current = refresh;
  }, [refresh]);

  useEffect(() => {
    if (!enabled) return undefined;
    let lastRun = Date.now();
    const run = () => {
      if (document.visibilityState !== "visible") return;
      lastRun = Date.now();
      latest.current();
    };
    // Back on the tab: catch up at once if a refresh was skipped while it was hidden.
    const back = () => {
      if (Date.now() - lastRun >= intervalMs) run();
    };
    const timer = setInterval(run, intervalMs);
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
    };
  }, [enabled, intervalMs]);
}
