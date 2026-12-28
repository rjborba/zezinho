// Never accept a database URL from the environment. Private temporary Unix socket only.
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import pg from "pg";

const root = mkdtempSync("/tmp/zez-mcp-");
const env = { PATH: process.env.PATH, HOME: root, LANG: "C.UTF-8" };
const pgctl = (...args) => execFileSync("pg_ctl", ["-D", root + "/pg", ...args], { env, stdio: "inherit" });
const url = (role) => "postgres://" + role + "@localhost/postgres?host=" + encodeURIComponent(root);
const owner = new pg.Client({ connectionString: url("postgres") });
const random = () => randomBytes(32).toString("hex");
const tokens = { ZEZINHO_MCP_READ: random(), ZEZINHO_MCP_WRITE: random(), ZEZINHO_MCP_DESTRUCTIVE: random() };
async function port() {
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const n = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  return String(n);
}
async function stop(child) {
  if (child.exitCode !== null || child.signalCode) return;
  child.kill();
  await once(child, "exit");
}
async function run(phase) {
  const number = await port();
  const server = spawn(process.execPath, boot, {
    env: {
      ...env,
      ...tokens,
      ZEZINHO_MCP_ENABLED: "true",
      ZEZINHO_MCP_PORT: number,
      ZEZINHO_MCP_DATABASE_URL: url("zezinho_mcp"),
    },
  });
  let logs = "";
  for (const stream of [server.stdout, server.stderr]) stream.on("data", (v) => (logs += v));
  try {
    const endpoint = "http://127.0.0.1:" + number + "/mcp";
    for (let i = 0; i < 100; i++) {
      const response = await fetch(endpoint).catch(() => null);
      if (response) {
        assert.equal(response.status, 401);
        break;
      }
      assert.equal(server.exitCode, null, "MCP não iniciou");
      await delay(100);
    }
    const client = spawn("python3", ["tests/mcp_client.py", endpoint, phase], {
      env: { ...env, ...tokens },
      stdio: "inherit",
    });
    assert.equal((await once(client, "exit"))[0], 0);
  } finally {
    await stop(server);
    assert.equal(logs.length, 0, "O servidor escreveu logs inesperados");
  }
}

const boot = ["--import", "tsx", "src/mcp/main.ts"];
let started = false;
try {
  assert.match(execFileSync(process.execPath, boot, { env, timeout: 10000 }).toString(), /desabilitado/);
  execFileSync(
    "initdb",
    ["-D", root + "/pg", "-U", "postgres", "--auth-local=trust", "--auth-host=reject", "--locale=C", "-E", "UTF8"],
    { env },
  );
  pgctl("-l", root + "/pg.log", "-o", "-k " + root + " -c listen_addresses=''", "-w", "start");
  started = true;
  await owner.connect();
  assert.equal((await owner.query("show data_directory")).rows[0].data_directory, root + "/pg");
  await owner.query(
    "create role anon; create role authenticated; create role service_role bypassrls; create role web_qa login in role anon",
  );
  const apply = (path) => owner.query(readFileSync(path, "utf8"));
  for (const file of readdirSync("db/migrations").sort()) await apply("db/migrations/" + file);
  await apply("db/mcp-role.sql");
  const can = async (table, permission) =>
    (await owner.query("select has_any_column_privilege('zezinho_mcp', $1, $2) as ok", [table, permission]))
      .rows[0].ok;
  assert.equal(await can("items", "select"), true);
  assert.equal(await can("items", "insert"), false);
  assert.equal(await can("stock_entries", "update"), false);
  await apply("db/mcp-write.sql");
  assert.equal(
    (await owner.query("select has_table_privilege('zezinho_mcp','stock_entries','delete') as ok")).rows[0].ok,
    false,
  );
  await apply("db/mcp-delete.sql");
  await owner.query("grant select on items,stock_entries,medication_schedule_history to service_role"); // Base administrativa só no cluster de teste.
  for (const file of readdirSync("tests").filter((n) => n.endsWith(".sql"))) {
    await apply("tests/" + file);
    console.log("OK", file);
  }
  for (const test of [
    "has_table_privilege('zezinho_mcp','items','delete')",
    "has_function_privilege('zezinho_mcp','public.get_medication_stock_forecast(timestamptz)','execute')",
    "has_schema_privilege('anon','zezinho_mcp','usage')",
    "has_column_privilege('zezinho_mcp','items','id','insert')",
    "has_column_privilege('zezinho_mcp','stock_entries','id','insert')",
    "has_table_privilege('zezinho_mcp','zezinho_mcp.receipts','delete')",
  ]) {
    assert.equal((await owner.query("select " + test + " as permitted")).rows[0].permitted, false);
  }
  // Simulate a receipt failure after the stock insert to check atomic rollback.
  await owner.query(
    "alter table zezinho_mcp.receipts add constraint qa_failure check (request_id <> '18caac0c-c140-47ec-a7be-5875ed1b7515')",
  );
  await run("main");
  assert.equal(
    (await owner.query("select count(*)::int as n from stock_entries where remaining_quantity=9.875")).rows[0].n,
    0,
  );
  tokens.ZEZINHO_MCP_WRITE = random(); // A rotation must not reset idempotency.
  await owner.query("update zezinho_mcp.receipts set created_at=now()-interval '2 years'");
  await run("restart");
  assert.equal(
    (await owner.query("select count(*)::int as n from stock_entries where remaining_quantity=7.125")).rows[0].n,
    1,
  );
  if (process.argv.includes("--ui")) {
    const { browserTest } = await import("./mcp-browser.mjs");
    await browserTest({ env, db: url("web_qa"), number: await port(), stop });
  }
  console.log("OK MCP + PostgreSQL sintético");
} finally {
  await owner.end();
  if (started) pgctl("-m", "fast", "-w", "stop");
  rmSync(root, { recursive: true, force: true });
}
