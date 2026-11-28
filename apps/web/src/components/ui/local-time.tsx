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

/** Just the date, e.g. "on 30 Nov 2026" style ("30 Nov 2026"), in the viewer's timezone. */
export function LocalDate({ iso, prefix = "on ", fallback = "" }: { iso: string; prefix?: string; fallback?: string }) {
  const isClient = useIsClient();
  return <>{isClient ? `${prefix}${new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}` : fallback}</>;
}
