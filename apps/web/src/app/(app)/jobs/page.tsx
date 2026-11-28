"use client";

import { Briefcase } from "lucide-react";
import { ComingSoon } from "@/components/app/coming-soon";

export default function JobsPage() {
  return (
    <ComingSoon
      icon={Briefcase}
      phase="Phase 3"
      title="Your best-matching jobs"
      description="A ranked feed of jobs from LinkedIn, Indeed, Naukri listings and company career pages, scored against your profile."
      bullets={["🎯 Match score with reasons & gaps for every job", "🏠 Filtered by your remote / hybrid / onsite priority", "🚀 One click to start the agent pipeline for a job"]}
    />
  );
}
