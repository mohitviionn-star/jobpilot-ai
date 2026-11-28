import type { NextRequest } from "next/server";

/**
 * The PUBLIC address of the site (e.g. https://jobpilot.88.222.213.55.nip.io), for server redirects.
 * Behind Nginx + Docker, request.url is the container's own address (http://0.0.0.0:3000),
 * so we read the headers Nginx forwards (Host + X-Forwarded-Proto), falling back to NEXT_PUBLIC_APP_URL.
 */
export function publicOrigin(request: NextRequest): string {
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ?? "https";
  if (host && !/^(0\.0\.0\.0|127\.0\.0\.1)(:\d+)?$/.test(host)) {
    const scheme = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ? "http" : proto;
    return `${scheme}://${host}`;
  }
  return (process.env.NEXT_PUBLIC_APP_URL ?? request.nextUrl.origin).replace(/\/$/, "");
}
