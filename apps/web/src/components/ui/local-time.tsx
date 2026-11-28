"use client";

import { useSyncExternalStore } from "react";

/**
 * True only in the browser (after hydration). Lets us render time/locale-dependent
 * text ONLY on the client, so the server HTML (UTC) and the browser (your timezone)
 * never disagree. That disagreement is a "hydration mismatch" error.
 */
export function useIsClient() {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

/** Formats a date in the viewer's own timezone and locale. */
export function LocalTime({ iso, fallback = "…" }: { iso: string; fallback?: string }) {
  const isClient = useIsClient();
  return <>{isClient ? new Date(iso).toLocaleString() : fallback}</>;
}
