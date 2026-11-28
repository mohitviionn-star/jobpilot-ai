import { AuthShowcase } from "@/components/auth/auth-showcase";
import { Logo } from "@/components/logo";

/**
 * Shared layout for /login, /signup and /check-email.
 * The "(auth)" folder name in brackets is a Next.js "route group": it groups
 * pages under one layout without adding "/auth" to the URL.
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="hidden lg:block">
        <div className="sticky top-0 h-dvh">
          <AuthShowcase />
        </div>
      </aside>
      <main className="bg-grid-light relative flex flex-col px-6 py-8 sm:px-10">
        <Logo />
        <div className="flex flex-1 items-center justify-center py-10">{children}</div>
      </main>
    </div>
  );
}
