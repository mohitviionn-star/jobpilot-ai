import { NextResponse } from "next/server";

/** Used by Docker / uptime monitors to check the app is alive. */
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({ status: "ok", time: new Date().toISOString() });
}
