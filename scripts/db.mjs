#!/usr/bin/env node
/**
 * Small wrapper around the Supabase CLI so database commands read the
 * connection string from .env.local (never typed on the command line).
 *
 *   pnpm db:push     -> apply new files in supabase/migrations to the database
 *   pnpm db:status   -> show which migrations are applied
 */
import { readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";

const envFile = existsSync(".env.local") ? ".env.local" : ".env";
const env = Object.fromEntries(
  readFileSync(envFile, "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z0-9_]+=/.test(l))
    .map((l) => {
      const i = l.indexOf("=");
      const value = l.slice(i + 1).replace(/\s+#.*$/, "").trim().replace(/^"|"$/g, "");
      return [l.slice(0, i), value];
    }),
);

const dbUrl = process.env.DIRECT_URL || env.DIRECT_URL;
if (!dbUrl || dbUrl.includes("[YOUR-PASSWORD]")) {
  console.error(`DIRECT_URL is missing or still has [YOUR-PASSWORD] in ${envFile}`);
  process.exit(1);
}

const commands = {
  push: ["db", "push", "--db-url", dbUrl, "--yes"],
  status: ["migration", "list", "--db-url", dbUrl],
};

const cmd = commands[process.argv[2]];
if (!cmd) {
  console.error(`Usage: node scripts/db.mjs <${Object.keys(commands).join("|")}>`);
  process.exit(1);
}

// Call the CLI binary directly (no shell) so special characters in the password are safe.
const result = spawnSync(process.execPath, ["node_modules/supabase/dist/supabase.js", ...cmd], { stdio: "inherit" });
if (result.error) console.error(result.error.message);
process.exit(result.status ?? 1);
