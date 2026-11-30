"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Bot, Briefcase, ClipboardCheck, LayoutDashboard, ListChecks, Plane, LogOut, Menu, Plug, Settings, UserRound, X } from "lucide-react";
import { Logo } from "@/components/logo";
import { cn } from "@/lib/utils";

const NAV: { href: string; label: string; icon: typeof Bot; soon?: string }[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/jobs", label: "Jobs", icon: Briefcase },
  { href: "/autopilot", label: "Autopilot", icon: Plane },
  { href: "/runs", label: "Agent runs", icon: ListChecks },
  { href: "/apply", label: "Apply manually", icon: ClipboardCheck },
  { href: "/copilot", label: "AI Copilot", icon: Bot },
  { href: "/connectors", label: "Connectors", icon: Plug },
  { href: "/profile", label: "Profile", icon: UserRound },
  { href: "/settings", label: "Settings", icon: Settings },
];

type ShellUser = { name: string; email: string; avatarUrl: string | null };

function Sidebar({ user, onNavigate }: { user: ShellUser; onNavigate?: () => void }) {
  const pathname = usePathname();
  const initials = user.name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="flex h-full flex-col bg-white/70 px-4 py-6 backdrop-blur-xl">
      <div className="px-2">
        <Logo />
      </div>
      <nav className="mt-10 flex-1 space-y-1">
        {NAV.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              className={cn(
                "relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors",
                active ? "text-brand-700" : "text-muted hover:text-ink",
              )}
            >
              {active && (
                <motion.span
                  layoutId="nav-active"
                  className="absolute inset-0 -z-10 rounded-xl bg-brand-50 ring-1 ring-brand-100"
                  transition={{ type: "spring", stiffness: 400, damping: 34 }}
                />
              )}
              <item.icon className="size-4.5" />
              {item.label}
              {item.soon && (
                <span className="ml-auto rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">{item.soon}</span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="rounded-2xl border border-line bg-white p-3">
        <div className="flex items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-violet-600 text-xs font-bold text-white">
            {initials}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{user.name}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
          </div>
        </div>
        <form action="/auth/signout" method="post" className="mt-3">
          <button className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg py-1.5 text-xs font-semibold text-muted hover:bg-canvas hover:text-ink">
            <LogOut className="size-3.5" /> Log out
          </button>
        </form>
      </div>
    </div>
  );
}

export function AppShell({ user, children }: { user: ShellUser; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="bg-grid-light min-h-dvh">
      {/* desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-line lg:block">
        <Sidebar user={user} />
      </aside>

      {/* mobile top bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-white/80 px-4 py-3 backdrop-blur lg:hidden">
        <Logo />
        <button onClick={() => setOpen(true)} className="cursor-pointer rounded-lg p-2 hover:bg-canvas" aria-label="Open menu">
          <Menu className="size-5" />
        </button>
      </header>

      <AnimatePresence>
        {open && (
          <>
            <motion.div
              className="fixed inset-0 z-40 bg-ink/40 backdrop-blur-sm lg:hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setOpen(false)}
            />
            <motion.aside
              className="fixed inset-y-0 left-0 z-50 w-72 shadow-2xl lg:hidden"
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", stiffness: 300, damping: 32 }}
            >
              <button
                onClick={() => setOpen(false)}
                className="absolute top-5 right-4 z-10 cursor-pointer rounded-lg p-2 hover:bg-canvas"
                aria-label="Close menu"
              >
                <X className="size-5" />
              </button>
              <Sidebar user={user} onNavigate={() => setOpen(false)} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <main className="lg:pl-64">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-8 sm:py-10">{children}</div>
      </main>
    </div>
  );
}
