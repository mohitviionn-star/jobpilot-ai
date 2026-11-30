import type { Metadata } from "next";
import { headers } from "next/headers";
import { Bot, LogOut, Mail, ShieldCheck } from "lucide-react";
import { McpTokens } from "@/components/settings/mcp-tokens";
import { listMcpTokens } from "@/lib/actions/mcp-tokens";
import { getUser } from "@/lib/supabase/server";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { PasswordForm } from "@/components/settings/password-form";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const user = await getUser();
  const tokens = await listMcpTokens();
  // the public address of this site (behind Nginx the forwarded headers carry it)
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const mcpUrl = `${proto}://${host}/api/mcp`;

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-3xl font-extrabold tracking-tight">Settings</h1>

      <Card>
        <CardTitle>Account</CardTitle>
        <CardDescription>How you sign in to JobPilot.</CardDescription>
        <div className="mt-5 flex items-center gap-3 rounded-xl bg-canvas p-4">
          <Mail className="size-5 text-brand-600" />
          <div>
            <p className="text-sm font-semibold">{user?.email}</p>
            <p className="text-xs text-muted">Signed in via {user?.app_metadata.provider ?? "email"}</p>
          </div>
        </div>
      </Card>

      <Card>
        <CardTitle>Password</CardTitle>
        <CardDescription>Set or change your password, so you can log in without waiting for an email link.</CardDescription>
        <PasswordForm />
      </Card>

      <Card>
        <CardTitle className="flex items-center gap-2">
          <Bot className="size-5 text-brand-600" /> Use JobPilot in Claude
        </CardTitle>
        <CardDescription>
          JobPilot is an MCP server. Create a token to connect Claude Code and ask things like “what are my best matches?” or “run the agents on
          job X”. Each token only sees your data, and you can revoke it any time.
        </CardDescription>
        <McpTokens initial={tokens} mcpUrl={mcpUrl} />
      </Card>

      <Card>
        <CardTitle className="flex items-center gap-2">
          <ShieldCheck className="size-5 text-emerald-600" /> Privacy
        </CardTitle>
        <CardDescription>
          Your resume is stored in a private, encrypted bucket that only your account can access. JobPilot never sends emails or
          posts without your click.
        </CardDescription>
      </Card>

      <form action="/auth/signout" method="post">
        <button className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-line bg-white px-4 py-2.5 text-sm font-semibold hover:bg-canvas">
          <LogOut className="size-4" /> Log out
        </button>
      </form>
    </div>
  );
}
