import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInThisContext } from "node:vm";
import ts from "typescript";

function browserPreferences() {
  const jar = new Map();
  let allowed = true;
  function load(path) {
    const source = readFileSync(new URL(`../src/${path}.ts`, import.meta.url), "utf8");
    const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
    const result = { exports: {} };
    runInThisContext(`(function(require, exports) { ${outputText}\n})`)((name) => {
      if (name === "server-only") return {};
      if (name === "next/headers") return { cookies: async () => ({
        get: (key) => jar.get(key),
        set: (key, value, options) => jar.set(key, { value, options }),
      }) };
      if (name === "@/lib/require-access") return {
        requireAccess: async () => { if (!allowed) throw new Error("login required"); },
      };
      if (name === "@/lib/display-preferences") return load("lib/display-preferences");
      assert.fail(`Unexpected dependency: ${name}`);
    }, result.exports);
    return result.exports;
  }
  return {
    ...load("lib/display-preferences"),
    ...load("app/configuracoes/actions"),
    jar,
    revokeAccess() { allowed = false; },
  };
}

test("general items default to visible and the display preference is isolated by cookie jar", async () => {
  const first = browserPreferences();
  const second = browserPreferences();
  assert.equal(await first.getShowGeneralItems(), true);
  await first.setShowGeneralItems(false);
  assert.equal(await first.getShowGeneralItems(), false);
  assert.equal(await second.getShowGeneralItems(), true);
  const [saved] = first.jar.values();
  assert.equal(saved.options.path, "/");
  assert.equal(saved.options.httpOnly, true);
  assert.equal(saved.options.secure, true);
  assert.ok(saved.options.maxAge > 0);
  await first.setShowGeneralItems(true);
  assert.equal(await first.getShowGeneralItems(), true);
});

test("changing a display preference requires app access and a valid value", async () => {
  const browser = browserPreferences();
  await browser.setShowGeneralItems("false");
  assert.equal(browser.jar.size, 0);
  browser.revokeAccess();
  await assert.rejects(browser.setShowGeneralItems(false), /login required/);
  assert.equal(browser.jar.size, 0);
});
