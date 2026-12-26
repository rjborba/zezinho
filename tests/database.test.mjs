import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

test("a conexão com o PostgreSQL é criada só quando usada e reutiliza o pool", () => {
  const source = readFileSync(new URL("../src/lib/db.ts", import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const env = {};
  const pools = [];
  const result = { exports: {} };
  class FakePool {
    constructor(options) { pools.push(options); }
    on() {}
  }
  runInNewContext(`(function(require, module, exports) { ${compiled}\n})`, { process: { env } })((specifier) => {
    if (specifier === "server-only") return {};
    if (specifier === "pg") return { Pool: FakePool };
    assert.equal(specifier, "drizzle-orm/node-postgres");
    return { drizzle: ({ client }) => ({ client }) };
  }, result, result.exports);

  const { getDb, isDatabaseConfigured } = result.exports;
  assert.equal(isDatabaseConfigured(), false);
  assert.throws(getDb, /PostgreSQL não configurado/);
  assert.equal(pools.length, 0);
  env.ZEZINHO_DATABASE_URL = "postgresql://app@db/zezinho_test";
  assert.equal(isDatabaseConfigured(), true);
  assert.equal(getDb(), getDb());
  assert.equal(pools.length, 1);
  assert.equal(pools[0].connectionString, env.ZEZINHO_DATABASE_URL);
});
