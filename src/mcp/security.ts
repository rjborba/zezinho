import { timingSafeEqual } from "node:crypto";

export type Scope = "read" | "write" | "destructive";
const scopes: Scope[] = ["read", "write", "destructive"];
export function settings(env: NodeJS.ProcessEnv) {
  if (env.ZEZINHO_MCP_ENABLED !== "true") return null;
  const url = env.ZEZINHO_MCP_DATABASE_URL;
  const port = Number(env.ZEZINHO_MCP_PORT ?? 8787);
  const credentials = new Map<string, Scope>();
  for (const scope of scopes) {
    const value = env["ZEZINHO_MCP_" + scope.toUpperCase()];
    if (value === undefined) continue;
    if (!/^[a-f0-9]{64}$/.test(value) || credentials.has(value) || value === env.ZEZINHO_SESSION_SECRET)
      throw new Error("Configuração inválida");
    credentials.set(value, scope);
  }
  if (!url || !credentials.size || !Number.isInteger(port) || port < 1024 || port > 65535)
    throw new Error("Configuração incompleta");
  const database = new URL(url);
  if (
    !["postgres:", "postgresql:"].includes(database.protocol) ||
    !database.hostname ||
    database.pathname.length < 2 ||
    !database.username ||
    url === env.ZEZINHO_DATABASE_URL
  )
    throw new Error("Use uma conexão dedicada ao MCP.");
  return { port, url, credentials };
}
export type Config = NonNullable<ReturnType<typeof settings>>;
export function authorize(config: Config, header?: string) {
  if (!header || !/^Bearer [0-9a-f]{64}$/.test(header)) return;
  let granted: Scope | undefined;
  for (const [token, scope] of config.credentials) {
    if (timingSafeEqual(Buffer.from(header.slice(7)), Buffer.from(token))) granted = scope;
  }
  return granted;
}
