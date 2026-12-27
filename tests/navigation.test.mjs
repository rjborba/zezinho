import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInThisContext } from "node:vm";
import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);

function loadApp(overrides) {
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
  return load;
}

async function renderHome(showGeneralItems, items = [], archivedItems = []) {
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
    "@/lib/inventory": { getInventory: async () => ({ items, archivedItems, configured: true, error: false }) },
    "@/components/item-stock-balance": { ItemStockBalance: empty },
    "@/app/actions": { setItemArchivedAction: async () => {} },
    "@/components/item-form": { ItemForm: empty },
    "@/components/medication-details-dialog": { MedicationDetailsDialog: empty },
    "@/components/scheduled-entry-refresh": { ScheduledEntryRefresh: empty },
    "@/components/today-summary": { TodaySummary: empty },
  };
  const { default: Home } = loadApp(overrides)("app/page.tsx");
  const stream = await renderToReadableStream(createElement(Home));
  await stream.allReady;
  return new Response(stream).text();
}

test("a barra inferior tem Hoje e Agenda nos dois estados da preferência", async () => {
  for (const showGeneralItems of [true, false]) {
    const html = await renderHome(showGeneralItems);
    const nav = html.match(/<nav\b[^>]*aria-label="Navegação principal"[^>]*>(.*?)<\/nav>/s)?.[1] ?? "";
    assert.deepEqual([...nav.matchAll(/href="([^"]+)"/g)].map((match) => match[1]), [
      "/", "/agenda",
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

test("Sair no cabeçalho abre um diálogo e não envia o logout diretamente", async () => {
  const html = await renderHome(true);
  const header = html.match(/<header\b[^>]*>(.*?)<\/header>/s)?.[1] ?? "";
  const trigger = header.match(/<button\b[^>]*>Sair<\/button>/)?.[0] ?? "";
  assert.match(trigger, /type="button"/);
  assert.match(trigger, /aria-haspopup="dialog"/);
  assert.doesNotMatch(header, /<form\b|<dialog\b/);
});

test("o atalho Itens gerais fica em Hoje e acompanha a preferência", async () => {
  const shortcut = /<a\b[^>]*href="\/itens"[^>]*>(?:(?!<\/a>).)*Itens gerais/s;
  const enabled = await renderHome(true);
  const disabled = await renderHome(false);
  assert.match(enabled.match(/<main\b[^>]*>(.*?)<\/main>/s)[1], shortcut);
  assert.doesNotMatch(disabled, /href="\/itens(?:#|")|Itens gerais/);
});

test("Hoje reúne busca, cadastro, impressão e arquivados em uma única lista de medicamentos", async () => {
  const legacy = {
    id: "legacy", name: "Medicamento sem posologia", kind: "medicamento", unit: "unidade",
    medication: null, archivedAt: null, hasEntries: false, total: 0,
  };
  const archived = { ...legacy, id: "archived", name: "Medicamento arquivado", archivedAt: "2026-12-01" };

  for (const showGeneralItems of [true, false]) {
    const html = await renderHome(showGeneralItems, [legacy], [archived]);
    assert.match(html, /<button[^>]*id="novo-medicamento"/);
    assert.match(html, /Buscar medicamento ativo/);
    assert.match(html.replaceAll("<!-- -->", ""), /Arquivados \(1\)/);
    assert.match(html, /href="\/medicamentos\/imprimir"/);
    assert.doesNotMatch(html, /href="\/medicamentos(?:#|")|Medicamento arquivado/);
    assert.equal([...html.matchAll(/aria-label="Ver detalhes de Medicamento sem posologia"/g)].length, 1);
    assert.equal([...html.matchAll(/aria-label="Estoque de medicamentos"/g)].length, 1);
  }

  const empty = await renderHome(false);
  assert.match(empty, /<button[^>]*id="novo-medicamento"/);
  assert.doesNotMatch(empty, /href="\/medicamentos/);
});

test("o manifesto mantém apenas o atalho de itens gerais quando a preferência está ligada", async () => {
  for (const showGeneralItems of [true, false]) {
    const { GET } = loadApp({
      "@/lib/display-preferences": { getShowGeneralItems: async () => showGeneralItems },
    })("app/manifest.webmanifest/route.ts");
    const manifest = await (await GET()).json();
    assert.equal(manifest.start_url, "/");
    assert.deepEqual(manifest.shortcuts.map(({ url }) => url), showGeneralItems ? ["/itens"] : []);
  }
});

test("o caminho antigo e itens ocultos levam a Hoje após a autenticação, preservando a rota de impressão", () => {
  const { NextRequest } = require("next/server");
  const { proxy } = loadApp({
    "@/lib/access": {
      hasAccessSession: (value) => value === "qa", requiresAccessPassword: () => true, sessionCookie: "session",
    },
    "@/lib/display-preferences": {
      generalItemsCookie: "general-items", showGeneralItemsForCookie: (value) => value !== "hidden",
    },
  })("proxy.ts");
  const get = (path, cookie) => proxy(new NextRequest(`https://zezinho.test${path}`, { headers: { cookie } }));
  assert.equal(get("/medicamentos", "").headers.get("location"), "https://zezinho.test/login");
  assert.equal(get("/medicamentos/imprimir", "").headers.get("location"), "https://zezinho.test/login");
  const legacy = get("/medicamentos", "session=qa");
  assert.equal(legacy.status, 307);
  assert.equal(legacy.headers.get("location"), "https://zezinho.test/");
  assert.equal(get("/itens", "session=qa; general-items=hidden").headers.get("location"), "https://zezinho.test/");
  assert.equal(get("/medicamentos/imprimir", "session=qa").headers.get("location"), null);
});
