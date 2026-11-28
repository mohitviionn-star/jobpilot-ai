"use client";

import { Plug } from "lucide-react";
import { ComingSoon } from "@/components/app/coming-soon";

export default function ConnectorsPage() {
  return (
    <ComingSoon
      icon={Plug}
      phase="Phase 1"
      title="Connectors Hub"
      description="Connect your accounts once. JobPilot works with them so you never have to open them."
      bullets={["🔗 LinkedIn: sign in & publish posts", "📧 Gmail: save outreach drafts with your resume attached", "🎯 Apollo: find decision makers' verified emails"]}
    />
  );
}
