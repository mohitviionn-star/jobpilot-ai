import path from "node:path";
import { loadEnvConfig } from "@next/env";
import type { NextConfig } from "next";

// One .env.local for the whole monorepo: load it from the repo root
loadEnvConfig(path.join(__dirname, "../../"));

const nextConfig: NextConfig = {
  // Produces a small self-contained server in .next/standalone, used by our Docker image
  output: "standalone",
  // Monorepo root, so the standalone build also includes workspace packages
  outputFileTracingRoot: path.join(__dirname, "../../"),
  // Our shared package ships TypeScript source, so Next must compile it
  transpilePackages: ["@jobpilot/shared"],
  serverExternalPackages: ["mammoth"],
  experimental: {
    serverActions: { bodySizeLimit: "2mb" },
  },
};

export default nextConfig;
