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

async function renderHome(showGeneralItems, items = [], archivedItems = [], options = {}) {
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
    "@/lib/inventory": { getInventory: async (kind) => {
      options.reads?.push(kind);
      return {
        items, archivedItems, configured: true, error: false,
        nextScheduledEntryAt: "2026-12-29T12:00:00Z", ...options.data,
      };
    } },
    "@/components/item-stock-balance": { ItemStockBalance: empty },
    "@/app/actions": { setItemArchivedAction: async () => {} },
    "@/components/item-form": { ItemForm: empty },
    "@/components/medication-details-dialog": { MedicationDetailsDialog: empty },
    "@/components/scheduled-entry-refresh": {
      ScheduledEntryRefresh: ({ at }) => createElement("span", { "data-refresh-at": at }),
    },
    "@/lib/use-current-time": { useCurrentTime: () => Date.parse("2026-12-29T01:00:00Z") },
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
  assert.match(enabled, shortcut);
  assert.doesNotMatch(disabled, /href="\/itens(?:#|")|Itens gerais/);
});

const legacy = {
  id: "legacy", name: "Medicamento sem posologia", kind: "medicamento", unit: "unidade",
  medication: null, archivedAt: null, hasEntries: false, total: 0,
};
const archived = { ...legacy, id: "archived", name: "Medicamento arquivado", archivedAt: "2026-12-01" };

test("Hoje abre no calendário compartilhado, em Dia e na data de Recife, com uma leitura de estoque", async () => {
  for (const showGeneralItems of [true, false]) {
    const reads = [];
    const html = await renderHome(showGeneralItems, [legacy], [archived], { reads });
    assert.deepEqual(reads, [showGeneralItems ? undefined : "medicamento"]);
    assert.equal([...html.matchAll(/aria-label="Agenda de medicamentos"/g)].length, 1);
    assert.match(html, /<button[^>]*aria-pressed="true"[^>]*>Dia<\/button>/);
    assert.match(html, /aria-label="Escolher data"[^>]*value="2026-12-28"/);
    assert.match(html, /Medicamento sem posologia.*Saldo não informado/);
    assert.equal([...html.matchAll(/data-refresh-at="2026-12-29T12:00:00Z"/g)].length, 1);
    assert.doesNotMatch(html, /<iframe|Próximo horário|Estoque de medicamentos|Medicamento arquivado/);
  }
});

test("Hoje mantém o atalho de cadastro e oferece a busca e o estoque em um controle secundário", async () => {
  for (const items of [[legacy], []]) {
    const html = await renderHome(false, items, [archived]);
    assert.match(html, /<button[^>]*id="novo-medicamento"/);
    assert.match(html, /<button[^>]*id="medicamentos"[^>]*aria-haspopup="dialog"[^>]*>.*Medicamentos e estoque/s);
    assert.doesNotMatch(html, /Buscar medicamento ativo|Estoque de medicamentos|<dialog/);
  }
});

test("Hoje comunica falha ou falta de configuração sem renderizar estoque ou habilitar alterações", async () => {
  for (const data of [{ error: true }, { configured: false }]) {
    const html = await renderHome(false, [legacy], [archived], { data });
    assert.match(html, data.error ? /Não foi possível carregar/ : /Configure o PostgreSQL/);
    assert.doesNotMatch(html, /aria-label="Agenda de medicamentos"|Medicamento sem posologia|Estoque de medicamentos/);
    assert.match(html, /<button[^>]*id="novo-medicamento"[^>]*disabled/);
    assert.match(html, /<button[^>]*id="medicamentos"[^>]*disabled/);
  }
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
  for (const path of ["/", "/agenda"]) {
    assert.equal(get(path, "").headers.get("location"), "https://zezinho.test/login");
  }
  assert.equal(get("/medicamentos", "").headers.get("location"), "https://zezinho.test/login");
  assert.equal(get("/medicamentos/imprimir", "").headers.get("location"), "https://zezinho.test/login");
  const legacy = get("/medicamentos", "session=qa");
  assert.equal(legacy.status, 307);
  assert.equal(legacy.headers.get("location"), "https://zezinho.test/");
  assert.equal(get("/itens", "session=qa; general-items=hidden").headers.get("location"), "https://zezinho.test/");
  assert.equal(get("/medicamentos/imprimir", "session=qa").headers.get("location"), null);
});
