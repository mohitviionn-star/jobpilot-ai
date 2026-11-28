import type { Metadata } from "next";
import { LogOut, Mail, ShieldCheck } from "lucide-react";
import { getUser } from "@/lib/supabase/server";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { PasswordForm } from "@/components/settings/password-form";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const user = await getUser();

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
