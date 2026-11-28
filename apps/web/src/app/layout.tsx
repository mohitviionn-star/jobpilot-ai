import type { Metadata } from "next";
import { Geist_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { MotionConfig } from "motion/react";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "JobPilot AI: your autopilot for the job hunt",
    template: "%s · JobPilot AI",
  },
  description:
    "JobPilot finds your best-matching jobs, tailors your resume, finds the hiring decision makers and drafts personalised emails straight into your Gmail.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      {/* suppressHydrationWarning: browser extensions (e.g. ColorZilla's cz-shortcut-listen) add attributes
          to <body> before React loads. This only ignores attribute differences on <body> itself, not its children. */}
      <body className={`${jakarta.variable} ${geistMono.variable} antialiased`} suppressHydrationWarning>
        {/* "user" = respect the OS "reduce motion" accessibility setting */}
        <MotionConfig reducedMotion="user">{children}</MotionConfig>
      </body>
    </html>
  );
}
