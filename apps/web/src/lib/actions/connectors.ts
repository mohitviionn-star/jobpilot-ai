"use server";

/**
 * Server actions for the Connectors page. Every action re-checks the logged-in user
 * and only ever touches THAT user's connection row.
 */
import { revalidatePath } from "next/cache";
import {
  JOB_SOURCES,
  apolloVerifyKey,
  ConnectorError,
  deleteConnection,
  getAccessToken,
  gmailCreateDraft,
  gmailProfile,
  googleRevoke,
  linkedinAccountInfo,
  loadCredentials,
  markConnection,
  saveConnection,
  type ApiKeyCredentials,
  type OAuthCredentials,
  type ProviderId,
} from "@jobpilot/connectors";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ActionResult } from "@/lib/types";

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in");
  return { supabase, user };
}

function toMessage(err: unknown) {
  if (err instanceof ConnectorError) return err.message;
  console.error("[connectors]", err);
  return "Something went wrong. Please try again.";
}

export async function connectApollo(apiKey: string): Promise<ActionResult> {
  const { user } = await requireUser();
  try {
    const account = await apolloVerifyKey(apiKey);
    const credentials: ApiKeyCredentials = { kind: "api_key", api_key: apiKey.trim() };
    await saveConnection(createAdminClient(), user.id, "apollo", credentials, account);
    revalidatePath("/connectors");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: toMessage(err) };
  }
}

export async function disconnect(provider: ProviderId): Promise<ActionResult> {
  const { user } = await requireUser();
  const admin = createAdminClient();
  try {
    // Also revoke on Google's side, so the token stops working everywhere
    if (provider === "gmail") {
      const loaded = await loadCredentials<OAuthCredentials>(admin, user.id, "gmail").catch(() => null);
      if (loaded) await googleRevoke(loaded.credentials);
    }
    await deleteConnection(admin, user.id, provider);
    revalidatePath("/connectors");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: toMessage(err) };
  }
}

/** Health check: proves the stored credentials still work. */
export async function testConnection(provider: ProviderId): Promise<ActionResult<{ detail: string }>> {
  const { user } = await requireUser();
  const admin = createAdminClient();
  try {
    let detail: string;
    if (provider === "gmail") {
      const { accessToken } = await getAccessToken(admin, user.id, "gmail");
      const profile = await gmailProfile(accessToken);
      detail = `Connected to ${profile.emailAddress}`;
    } else if (provider === "linkedin") {
      const { accessToken } = await getAccessToken(admin, user.id, "linkedin");
      const info = await linkedinAccountInfo(accessToken);
      detail = `Connected as ${info.label}`;
    } else {
      const loaded = await loadCredentials<ApiKeyCredentials>(admin, user.id, "apollo");
      if (!loaded) throw new ConnectorError("Apollo is not connected.", true);
      await apolloVerifyKey(loaded.credentials.api_key);
      detail = "Apollo API key is valid";
    }
    await markConnection(admin, user.id, provider, "connected", null);
    revalidatePath("/connectors");
    return { ok: true, data: { detail } };
  } catch (err) {
    const needsReconnect = err instanceof ConnectorError && err.needsReconnect;
    await markConnection(admin, user.id, provider, needsReconnect ? "expired" : "error", toMessage(err));
    revalidatePath("/connectors");
    return { ok: false, error: toMessage(err) };
  }
}

/** Puts a sample draft in the user's own Gmail, proving the end-to-end draft flow works. */
export async function sendTestDraft(): Promise<ActionResult<{ url: string }>> {
  const { user } = await requireUser();
  const admin = createAdminClient();
  try {
    const { accessToken } = await getAccessToken(admin, user.id, "gmail");
    const { emailAddress } = await gmailProfile(accessToken);
    const draft = await gmailCreateDraft(accessToken, {
      to: emailAddress,
      subject: "✈️ JobPilot test draft: your Gmail is connected",
      html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#0f172a">
        <h2 style="color:#4f46e5;margin:0 0 8px">JobPilot is connected to your Gmail 🎉</h2>
        <p>This is a <b>test draft</b>. In Phase 5, JobPilot will put personalised emails to hiring
        decision makers here every morning, each with a resume tailored to the job attached.</p>
        <p><b>JobPilot never sends anything.</b> You review each draft and press Send yourself.</p>
        <p style="color:#64748b;font-size:12px">You can safely delete this draft.</p></div>`,
    });
    return { ok: true, data: { url: draft.url } };
  } catch (err) {
    return { ok: false, error: toMessage(err) };
  }
}

export async function setJobSource(source: string, enabled: boolean): Promise<ActionResult> {
  if (!JOB_SOURCES.some((s) => s.id === source)) return { ok: false, error: "Unknown source" };
  const { supabase, user } = await requireUser();
  const { error } = await supabase.from("job_source_settings").upsert({ user_id: user.id, source, enabled });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/connectors");
  return { ok: true };
}
