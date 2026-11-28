import type { Metadata } from "next";
import { getAutopilot } from "@/lib/actions/autopilot";
import { AutopilotView } from "@/components/autopilot/autopilot-view";

export const metadata: Metadata = { title: "Autopilot" };

export default async function AutopilotPage() {
  const data = await getAutopilot();
  return <AutopilotView initial={data} />;
}
