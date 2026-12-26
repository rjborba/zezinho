import assert from "node:assert/strict";
import { scryptSync } from "node:crypto";
import { test } from "node:test";

import {
  checkAccessPassword,
  createAccessSession,
  hasAccessSession,
  hasAccessSettings,
  requiresAccessPassword,
} from "../src/lib/access.ts";

const salt = Buffer.alloc(16, 1);
const password = "senha fictícia para os testes";
function passwordHash(value) {
  return `${salt.toString("hex")}:${scryptSync(value, salt, 64).toString("hex")}`;
}

test("a instância local permanece fechada sem as duas configurações de acesso", () => {
  process.env.ZEZINHO_DATABASE_URL = "postgresql://app@db/zezinho_test";
  assert.equal(requiresAccessPassword(), true);
  assert.equal(hasAccessSettings(), false);
  assert.equal(hasAccessSession(undefined), false);
  assert.throws(createAccessSession);
  delete process.env.ZEZINHO_DATABASE_URL;
});

test("a sessão rejeita adulteração, expiração e rotação da senha", async (t) => {
  process.env.ZEZINHO_ACCESS_PASSWORD_HASH = passwordHash(password);
  process.env.ZEZINHO_SESSION_SECRET = "a".repeat(64);
  t.after(() => {
    delete process.env.ZEZINHO_ACCESS_PASSWORD_HASH;
    delete process.env.ZEZINHO_SESSION_SECRET;
  });

  assert.equal(await checkAccessPassword(password), true);
  assert.equal(await checkAccessPassword("outra senha"), false);
  const session = createAccessSession();
  assert.equal(hasAccessSession(session), true);
  assert.equal(hasAccessSession(session.replace(/^[^.]+/, "9999999999")), false);

  t.mock.method(Date, "now", () => (Number(session.split(".")[0]) + 1) * 1000);
  assert.equal(hasAccessSession(session), false);
  t.mock.restoreAll();

  process.env.ZEZINHO_ACCESS_PASSWORD_HASH = passwordHash("senha nova");
  assert.equal(hasAccessSession(session), false);
  assert.equal(hasAccessSession(createAccessSession()), true);
});
