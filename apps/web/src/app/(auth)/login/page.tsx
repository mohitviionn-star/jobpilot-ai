import type { Metadata } from "next";
import { AuthForm } from "@/components/auth/auth-form";

export const metadata: Metadata = { title: "Log in" };

const ERRORS: Record<string, string> = {
  auth_callback: "That sign-in link is invalid or has expired. Please try again.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;
  return <AuthForm mode="login" next={next} initialError={error ? (ERRORS[error] ?? error) : undefined} />;
}
