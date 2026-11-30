import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveMcpCaller } from "@/lib/mcp/auth";
import { buildMcpServer } from "@/lib/mcp/server";

export const dynamic = "force-dynamic";

/**
 * JobPilot MCP endpoint (Streamable HTTP, stateless).
 * Every request: check the Bearer token → build a server bound to that user → answer → done.
 * Stateless means no sessions to keep in memory, so server restarts never break a client.
 */
async function handle(request: Request) {
  const admin = createAdminClient();
  const caller = await resolveMcpCaller(admin, request.headers.get("authorization"));
  if (!caller) {
    return Response.json(
      { jsonrpc: "2.0", error: { code: -32001, message: "Missing or invalid JobPilot token. Create one in JobPilot → Settings → Use JobPilot in Claude." }, id: null },
      { status: 401, headers: { "WWW-Authenticate": 'Bearer realm="jobpilot"' } },
    );
  }
  const server = buildMcpServer(admin, caller.userId);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(request);
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;
