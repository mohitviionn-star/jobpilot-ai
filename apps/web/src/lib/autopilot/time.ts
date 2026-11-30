/** The user's LOCAL date (YYYY-MM-DD) and hour, from their timezone (e.g. "Asia/Kolkata"). */
export function localNow(timeZone: string | null | undefined, at: Date = new Date()) {
  let tz = timeZone || "Asia/Kolkata";
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: tz });
  } catch {
    tz = "Asia/Kolkata"; // unknown timezone name: fall back instead of crashing
  }
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")), minute: Number(get("minute")), timeZone: tz };
}
