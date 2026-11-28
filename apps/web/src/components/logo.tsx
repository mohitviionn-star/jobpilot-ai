import Link from "next/link";
import { Send } from "lucide-react";
import { cn } from "@/lib/utils";

export function Logo({ dark = false, className }: { dark?: boolean; className?: string }) {
  return (
    <Link href="/" className={cn("group inline-flex items-center gap-2.5", className)}>
      <span className="relative grid size-9 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-violet-600 shadow-lg shadow-brand-600/30 transition-transform group-hover:-rotate-6">
        <Send className="size-4.5 -translate-x-px translate-y-px text-white" strokeWidth={2.5} />
      </span>
      <span className={cn("text-lg font-extrabold tracking-tight", dark ? "text-white" : "text-ink")}>
        JobPilot<span className="text-brand-500"> AI</span>
      </span>
    </Link>
  );
}
