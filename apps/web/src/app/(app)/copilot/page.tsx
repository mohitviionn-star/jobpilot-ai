"use client";

import { Bot } from "lucide-react";
import { ComingSoon } from "@/components/app/coming-soon";

export default function CopilotPage() {
  return (
    <ComingSoon
      icon={Bot}
      phase="Phase 2"
      title="AI Copilot"
      description="Chat with an assistant that can act on your connected platforms."
      bullets={[
        "✍️ “Review my earlier LinkedIn posts and write a new one on …”",
        "📣 Publish to LinkedIn without leaving JobPilot",
        "🧭 Ask which roles you should target next",
      ]}
    />
  );
}
