import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInThisContext } from "node:vm";
import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);

async function renderHome(showGeneralItems) {
  const empty = () => null;
  const overrides = {
    "next/image": { default: empty },
    "next/link": { default: (props) => createElement("a", {
      href: props.href,
      "aria-label": props["aria-label"],
      "aria-haspopup": props["aria-haspopup"],
      "aria-current": props["aria-current"],
      "data-scroll": props.scroll,
    }, props.children) },
    "next/navigation": { usePathname: () => "/" },
    "next/server": { connection: async () => {} },
    "@/app/login/actions": { logoutAction: async () => {} },
    "@/lib/access": { requiresAccessPassword: () => true },
    "@/lib/display-preferences": { getShowGeneralItems: async () => showGeneralItems },
    "@/lib/inventory": { getInventory: async () => ({ items: [], configured: true, error: false }) },
    "@/components/item-stock-balance": { ItemStockBalance: empty },
    "@/components/home-medication-stock-list": { HomeMedicationStockList: empty },
    "@/components/scheduled-entry-refresh": { ScheduledEntryRefresh: empty },
    "@/components/today-summary": { TodaySummary: empty },
  };
  const modules = new Map();
  function load(path) {
    if (modules.has(path)) return modules.get(path);
    const source = readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
    const { outputText } = ts.transpileModule(source, { compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    } });
    const result = { exports: {} };
    runInThisContext(`(function(require, exports) { ${outputText}\n})`)((name) => {
      if (Object.hasOwn(overrides, name)) return overrides[name];
      if (name.startsWith("@/components/")) return load(`${name.slice(2)}.tsx`);
      if (name.startsWith("@/lib/")) return load(`${name.slice(2)}.ts`);
      return require(name);
    }, result.exports);
    modules.set(path, result.exports);
    return result.exports;
  }
  const { default: Home } = load("app/page.tsx");
  const stream = await renderToReadableStream(createElement(Home));
  await stream.allReady;
  return new Response(stream).text();
}

test("a barra inferior tem os mesmos três destinos nos dois estados da preferência", async () => {
  for (const showGeneralItems of [true, false]) {
    const html = await renderHome(showGeneralItems);
    const nav = html.match(/<nav\b[^>]*aria-label="Navegação principal"[^>]*>(.*?)<\/nav>/s)?.[1] ?? "";
    assert.deepEqual([...nav.matchAll(/href="([^"]+)"/g)].map((match) => match[1]), [
      "/", "/medicamentos", "/agenda",
    ]);
    assert.doesNotMatch(html, /href="\/entradas"|Registrar entrada/);
    assert.match(nav, /href="\/agenda"[^>]*aria-haspopup="dialog"[^>]*data-scroll="false"/);
  }
});

test("a engrenagem abre Configurações pelo cabeçalho nos dois estados", async () => {
  for (const showGeneralItems of [true, false]) {
    const html = await renderHome(showGeneralItems);
    const header = html.match(/<header\b[^>]*>(.*?)<\/header>/s)?.[1] ?? "";
    assert.match(header, /<a\b[^>]*href="\/configuracoes"[^>]*aria-label="Configurações"/);
  }
});

test("o atalho Itens gerais fica em Hoje e acompanha a preferência", async () => {
  const shortcut = /<a\b[^>]*href="\/itens"[^>]*>(?:(?!<\/a>).)*Itens gerais/s;
  const enabled = await renderHome(true);
  const disabled = await renderHome(false);
  assert.match(enabled.match(/<main\b[^>]*>(.*?)<\/main>/s)[1], shortcut);
  assert.doesNotMatch(disabled, /href="\/itens(?:#|")|Itens gerais/);
});
