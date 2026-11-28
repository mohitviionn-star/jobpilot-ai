import Link from "next/link";
import { Logo } from "@/components/logo";
import { Landing } from "@/components/marketing/landing";
import { getUser } from "@/lib/supabase/server";

export default async function HomePage() {
  const user = await getUser();

  return (
    <div className="min-h-dvh bg-brand-950 text-white">
      <header className="relative z-20 mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <Logo dark />
        <nav className="flex items-center gap-2 text-sm font-semibold">
          {user ? (
            <Link href="/dashboard" className="rounded-xl bg-white px-4 py-2 text-brand-900 hover:bg-brand-50">
              Open dashboard
            </Link>
          ) : (
            <>
              <Link href="/login" className="rounded-xl px-4 py-2 text-brand-100 hover:bg-white/10">
                Log in
              </Link>
              <Link href="/signup" className="rounded-xl bg-white px-4 py-2 text-brand-900 hover:bg-brand-50">
                Get started free
              </Link>
            </>
          )}
        </nav>
      </header>
      <Landing loggedIn={!!user} />
    </div>
  );
}
