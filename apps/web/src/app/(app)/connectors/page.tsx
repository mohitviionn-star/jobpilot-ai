import type { Metadata } from "next";
import { CONNECTORS, JOB_SOURCES } from "@jobpilot/connectors";
import { createClient } from "@/lib/supabase/server";
import { ConnectorsView, type ConnectionView } from "@/components/connectors/connectors-view";

export const metadata: Metadata = { title: "Connectors" };

// Only NON-secret columns: the browser role isn't even allowed to select encrypted_credentials
const CONNECTION_COLUMNS =
  "provider, status, account_label, account_avatar_url, expires_at, last_health_check_at, last_error, created_at";

export default async function ConnectorsPage({
  searchParams,
}: {
  searchParams: Promise<{ connected?: string; error?: string }>;
}) {
  const { connected, error } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [{ data: connections }, { data: sources }] = await Promise.all([
    supabase.from("connections").select(CONNECTION_COLUMNS).eq("user_id", user!.id).returns<ConnectionView[]>(),
    supabase.from("job_source_settings").select("source, enabled").eq("user_id", user!.id),
  ]);

  // Which connectors have their app credentials set on the server (else show "setup needed")
  const configured = {
    gmail: !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    linkedin: !!(process.env.LINKEDIN_CLIENT_ID && process.env.LINKEDIN_CLIENT_SECRET),
    apollo: true,
    hunter: true,
  };

  const sourceState = Object.fromEntries(
    JOB_SOURCES.map((s) => [s.id, sources?.find((r) => r.source === s.id)?.enabled ?? true]),
  );

  return (
    <ConnectorsView
      connectors={CONNECTORS}
      connections={connections ?? []}
      configured={configured}
      jobSources={JOB_SOURCES.map((s) => ({ ...s }))}
      jobSourceState={sourceState}
      flash={connected ? { ok: true, text: `${CONNECTORS.find((c) => c.id === connected)?.name ?? connected} connected!` } : error ? { ok: false, text: error } : null}
    />
  );
}
