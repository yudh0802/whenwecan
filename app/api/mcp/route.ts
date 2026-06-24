import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { toReqRes, toFetchResponse } from "fetch-to-node";
import { NextRequest } from "next/server";
import { buildServer } from "@/lib/mcp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handle(req: NextRequest): Promise<Response> {
  const bodyText = req.method === "POST" ? await req.text() : "";

  const headers = new Headers(req.headers);
  const passThrough = new Request(req.url, {
    method: req.method,
    headers,
    body: bodyText || undefined,
    duplex: bodyText ? "half" : undefined,
  } as RequestInit & { duplex?: "half" });

  const { req: nodeReq, res: nodeRes } = toReqRes(passThrough);

  const parsedBody = bodyText
    ? (() => {
        try {
          return JSON.parse(bodyText);
        } catch {
          return undefined;
        }
      })()
    : undefined;

  const server = buildServer();
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);

  nodeRes.on("close", () => {
    transport.close();
    server.close();
  });

  await transport.handleRequest(nodeReq, nodeRes, parsedBody);
  return toFetchResponse(nodeRes);
}

export async function POST(req: NextRequest) {
  return handle(req);
}
export async function GET(req: NextRequest) {
  return handle(req);
}
export async function DELETE(req: NextRequest) {
  return handle(req);
}
