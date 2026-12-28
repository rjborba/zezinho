import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { authorize, settings, type Config } from "./security";
import { call, instructions, list } from "./tools";

const limit = 65536;
function refuse(res: ServerResponse, status: number) {
  if (res.headersSent) return res.destroy();
  res.writeHead(status, { Connection: "close", ...(status === 401 ? { "WWW-Authenticate": "Bearer" } : {}) });
  res.end();
}
async function body(req: IncomingMessage, res: ServerResponse) {
  if (Number(req.headers["content-length"]) > limit) return refuse(res, 413);
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    if ((bytes += chunk.length) > limit) return refuse(res, 413);
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)), (key, v) => {
      if (key === "__proto__" || key === "constructor" || key === "prototype") throw new Error();
      return v;
    });
    if (!value || typeof value !== "object" || Array.isArray(value) || typeof value.method !== "string")
      return refuse(res, 400);
    return value;
  } catch {
    return refuse(res, 400);
  }
}

function start(config: Config) {
  const pool = new Pool({
    connectionString: config.url,
    max: 4,
    connectionTimeoutMillis: 3000,
    statement_timeout: 8000,
    lock_timeout: 3000,
  });
  pool.on("error", () => console.error("Conexão MCP interrompida."));
  const db = drizzle({ client: pool });
  const usage = new Map<string, { until: number; count: number }>();
  async function handle(req: IncomingMessage, res: ServerResponse) {
    res.setHeader("Cache-Control", "no-store");
    const h = req.headers;
    if (req.url !== "/mcp") return refuse(res, 404);
    if (
      h.host !== "127.0.0.1:" + config.port ||
      ["cookie", "origin", "forwarded", "x-forwarded-for", "x-forwarded-host", "mcp-session-id"].some(
        (k) => k in h,
      ) ||
      (req.headersDistinct.authorization?.length ?? 0) > 1 ||
      req.headersDistinct.host?.length !== 1
    )
      return refuse(res, 403);
    const scope = authorize(config, h.authorization);
    if (!scope) return refuse(res, 401);
    const now = Date.now();
    let window = usage.get(scope);
    if (!window || window.until <= now) {
      window = { until: now + 60000, count: 0 };
      usage.set(scope, window);
    }
    if (++window.count > 120) return refuse(res, 429);
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return refuse(res, 405);
    }
    if (h["content-encoding"] || !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(h["content-type"] ?? ""))
      return refuse(res, 415);
    const parsed = await body(req, res);
    if (!parsed) return;
    // Fresh transport and permissions for each POST. No session to inherit.
    const server = new Server(
      { name: "zezinho", version: "1.0.0" },
      { capabilities: { tools: {} }, instructions },
    );
    server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: list(scope) }));
    server.setRequestHandler(CallToolRequestSchema, async ({ params }) =>
      call(db, scope, params.name, params.arguments ?? {}),
    );
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.once("close", () => void server.close().catch(() => {}));
    await server.connect(transport);
    await transport.handleRequest(req, res, parsed);
  }
  const http = createServer({ maxHeaderSize: 8192, headersTimeout: 5000, requestTimeout: 10000 }, (req, res) => {
    void handle(req, res).catch(() => refuse(res, 500));
  });
  http.maxConnections = 24;
  http.setTimeout(15000, (socket) => socket.destroy());
  http.on("error", () => {
    console.error("Falha no listener privado.");
    process.exitCode = 1;
  });
  http.listen(config.port, "127.0.0.1");
  const stop = () => http.close(() => void pool.end());
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
}

try {
  const config = settings(process.env);
  if (config) start(config);
  else console.info("MCP desabilitado.");
} catch {
  console.error("Configuração MCP inválida.");
  process.exitCode = 1;
}
