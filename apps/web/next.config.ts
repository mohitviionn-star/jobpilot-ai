import path from "node:path";
import type { NextConfig } from "next";

// Env vars: the root .env.local is loaded by Node itself (see "dev"/"build" scripts in package.json,
// `node --env-file-if-exists=../../.env.local`). In production (Docker) they come from the container.

const nextConfig: NextConfig = {
  // Produces a small self-contained server in .next/standalone, used by our Docker image
  output: "standalone",
  // Monorepo root, so the standalone build also includes workspace packages
  outputFileTracingRoot: path.join(__dirname, "../../"),
  // Our shared package ships TypeScript source, so Next must compile it
  transpilePackages: ["@jobpilot/shared", "@jobpilot/connectors", "@jobpilot/jobs"],
  // Loaded by Node directly (not bundled): react-pdf needs the normal React build, not the react-server one
  serverExternalPackages: ["mammoth", "@react-pdf/renderer"],
  // pdfkit loads its standard fonts (Helvetica…) through a runtime require the file tracer can't see,
  // so the standalone/Docker build left them out ("Cannot load the standard font"). Copy them explicitly.
  outputFileTracingIncludes: {
    "/**/*": ["../../node_modules/.pnpm/pdfkit@*/node_modules/pdfkit/js/standard-fonts/**"],
  },
  // Lint runs as its own step (`pnpm lint`, also in CI); skip the duplicate inside `next build`
  eslint: { ignoreDuringBuilds: true },
  experimental: {
    serverActions: { bodySizeLimit: "2mb" },
  },
};

export default nextConfig;
