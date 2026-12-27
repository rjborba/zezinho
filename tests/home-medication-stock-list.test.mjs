import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInThisContext } from "node:vm";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const modules = new Map();
let uiNow = null;
let openDetails = false;
let stateIndex = 0;
function loadSource(path) {
  if (modules.has(path)) return modules.get(path);
  const source = readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const result = { exports: {} };
  runInThisContext(`(function(require, module, exports) { ${compiled}\n})`)((specifier) => {
    if (specifier === "@/lib/use-current-time") return { useCurrentTime: () => uiNow };
    if (specifier === "react") return { ...require("react"), useState: (initial) => [stateIndex++ === 0 && openDetails ? "aciclovir" : initial, () => {}] };
    if (specifier === "@/app/actions") return { createItemAction() {}, updateItemAction() {} };
    if (specifier.startsWith("@/lib/")) return loadSource(`${specifier.slice(2)}.ts`);
    if (specifier.startsWith("@/components/")) return loadSource(`${specifier.slice(2)}.tsx`);
    if (["clsx", "tailwind-merge", "class-variance-authority", "@radix-ui/react-slot"].includes(specifier)) return require(specifier);
    assert.ok(["react/jsx-runtime", "react", "react-dom", "lucide-react"].includes(specifier), specifier);
    return require(specifier);
  }, result, result.exports);
  modules.set(path, result.exports);
  return result.exports;
}

const { HomeMedicationStockList } = loadSource("components/home-medication-stock-list.tsx");
const item = (overrides = {}, details = {}) => ({
  id: "aciclovir", name: "Aciclovir", kind: "medicamento", unit: "unidade", total: 24, hasEntries: true,
  medication: { dosage: { amount: 400, unit: "mg" }, otherNames: ["Zovirax", "Hervirax"], ...details },
  ...overrides,
});
const render = (items) => { stateIndex = 0; return renderToStaticMarkup(createElement(HomeMedicationStockList, { items })); };

test("home medication rows show names, brands, strength and stock without verbose blocks", () => {
  const html = render([item()]);
  for (const value of ["Aciclovir", "Zovirax · Hervirax", "400 mg", "24", "un.", "Ver saldo de Aciclovir"]) {
    assert.ok(html.includes(value), value);
  }
  assert.equal((html.match(/<li /g) ?? []).length, 1);
  assert.doesNotMatch(html, /medication-forecast|medication-badge|Última reposição|Consumo médio|Média disponível|item-avatar/);
});

test("unknown quantities stay distinct from a recorded zero stock", () => {
  const unknown = render([item({ hasEntries: false, total: 0 })]);
  assert.match(unknown, /<strong>—<\/strong>/);
  assert.match(unknown, /saldo não informado/);
  const zero = render([item({ total: 0 })]);
  assert.match(zero, /<strong>0<\/strong>/);
  assert.doesNotMatch(zero, /saldo não informado/);
});

test("association strengths and fractional stock keep their separate units", () => {
  const html = render([item({ name: "Associação", total: 12.5, unit: "ml" }, {
    dosage: { components: [{ amount: 400, unit: "mg" }, { amount: 80, unit: "mg" }] },
  })]);
  assert.match(html, /400 mg \+ 80 mg/);
  assert.match(html, /<strong>12,5<\/strong>/);
  assert.match(html, />ml<\/span>/);
});

test("missing brands or medication details do not add empty brand lines or crash", () => {
  const noBrands = render([item({}, { otherNames: [] })]);
  assert.doesNotMatch(noBrands, /medication-commercial-names/);
  const missing = render([item({ medication: null })]);
  assert.match(missing, /Aciclovir/);
  assert.doesNotMatch(missing, /home-medication-dosage|medication-commercial-names/);
});

test("the compact summary preserves all rows and input values", () => {
  const items = [item(), item({ id: "second", name: "Outro medicamento" })];
  const before = JSON.stringify(items);
  assert.equal((render(items).match(/<li /g) ?? []).length, 2);
  assert.equal(JSON.stringify(items), before);
});

test("home shows a special-control badge only when the stored flag is true", () => {
  const html = render([
    item({ name: "Mirtazapina", requiresSpecialControl: true }),
    item({ id: "aciclovir", name: "Aciclovir", requiresSpecialControl: false }),
    item({ id: "antibiotic", name: "Sulfametoxazol + trimetoprima", requiresSpecialControl: false }),
    item({ id: "legacy", name: "Snapshot antigo", requiresPrescription: true }),
  ]);
  assert.equal((html.match(/data-badge="special-control"/g) ?? []).length, 1);
  assert.match(html, /Controle especial/);
  assert.doesNotMatch(html, /Receita necessária/);
  assert.equal((html.match(/<li /g) ?? []).length, 4);
});

test("the compact balance shows live estimated units and opens an auditable reference without inferring missing doses", () => {
  const medication = { productForm: "Comprimido", intake: { amount: 1, unit: "comprimido", stockMode: "manual" }, dosage: { amount: 400, unit: "mg" }, stockPerDose: 1, otherNames: ["Zovirax"], posology: { type: "daily", timesPerDay: 2, times: ["10:00", "21:00"], notes: "" }, period: { type: "indefinite" } };
  const referenceAt = "2026-10-26T23:59:00-03:00";
  const record = item({ total: 23, stockReferenceAt: referenceAt, medication, medicationHistory: [{ effectiveAt: referenceAt, medication, unit: "unidade" }] });
  try {
    uiNow = Date.parse("2026-10-27T10:00:00-03:00");
    assert.match(render([record]), /<strong>22<\/strong>/);
    assert.match(render([record]), /data-slot="home-stock-coverage">Acaba em 11 dias<\/strong>/);
    assert.doesNotMatch(render([record]), /estimadas|registradas/);
    uiNow = Date.parse("2026-10-27T21:00:00-03:00");
    assert.match(render([record]), /<strong>21<\/strong>/);
    openDetails = true;
    const html = render([record]);
    assert.match(html, /Saldo de referência/);
    assert.match(html, /23 un\./);
    assert.match(html, /Data de referência · Recife/);
    assert.match(html, /2 tomadas previstas/);
    assert.match(html, /Não confirma que as doses foram administradas/);
    const missing = render([item({ ...record, medication: { ...medication, intake: undefined } })]);
    assert.match(missing, /Quantidade por tomada não informada/);
    assert.doesNotMatch(missing, /estimadas|registradas/);
    const prn = { ...medication, posology: { type: "free", instructions: "Se necessário" } };
    assert.match(render([item({ ...record, medication: prn, total: 4 })]), /Uso conforme necessidade: sem previsão automática/);
    openDetails = false;
    assert.match(render([item({ ...record, total: 1 })]), /estimado esgotado/);
    assert.match(render([item({ ...record, total: 1 })]), /<strong>0<\/strong>/);
  } finally {
    uiNow = null;
    openDetails = false;
  }
});

test("Home identifies recorded balances as reference when no estimate is available", () => {
  assert.match(render([item({ total: 1 }, { productForm: "Comprimido" })]), /<span>Saldo de referência <\/span><strong>1<\/strong>/);
  assert.match(render([item({ total: 0 }, { productForm: "Comprimido" })]), /<span>Saldo de referência <\/span><strong>0<\/strong>/);
  assert.match(render([item()]), /<span>Saldo <\/span><strong>24<\/strong>/);
  assert.doesNotMatch(render([item()]), /estimadas|registradas/);
  assert.doesNotMatch(render([item({ hasEntries: false })]), /<span>Saldo /);
});

test("home displays the current calculated balance, refill date and color band without opening details", () => {
  const medication = { productForm: "Comprimido", intake: { amount: 1, unit: "comprimido", stockMode: "manual" }, dosage: { amount: 400, unit: "mg" }, stockPerDose: 1,
    posology: { type: "daily", timesPerDay: 1, times: ["10:00"], notes: "" }, period: { type: "indefinite" } };
  const referenceAt = "2026-10-26T23:59:00-03:00";
  const record = item({ stockReferenceAt: referenceAt, medication, medicationHistory: [{ effectiveAt: referenceAt, medication, unit: "unidade" }] });
  try {
    uiNow = Date.parse("2026-10-27T09:00:00-03:00");
    for (const [total, severity] of [[1,"critical"],[2,"critical"],[3,"soon"],[4,"soon"],[5,"week"],[6,"week"],[7,null],[8,null]]) {
      const html = render([{ ...record, total }]);
      assert.match(html, new RegExp(`<strong>${total}</strong>`));
      assert.match(html, new RegExp(`${total === 1 ? "Acaba hoje" : total === 2 ? "Acaba amanhã" : `Acaba em ${total - 1} dias`}<`));
      assert.ok(html.indexOf('data-slot="home-stock-coverage"') < html.indexOf('data-slot="home-stock-balance"'));
      assert.match(html, /Acaba em \d{2}\/\d{2}</);
      assert.doesNotMatch(html, /Repor/);
      const lastDose = new Date(Date.UTC(2026, 9, 27 + total - 1)).toISOString().slice(0, 10).split("-").reverse().join("/");
      assert.ok(html.includes(`Acaba em ${lastDose}`));
      if (severity) assert.match(html, new RegExp(`data-urgency="${severity}"`));
      else assert.match(html, /data-urgency="normal"/);
      assert.doesNotMatch(html, /role="dialog"/);
    }
    uiNow = Date.parse("2026-10-27T10:00:00-03:00");
    const exhausted = render([{ ...record, total: 1 }]);
    assert.match(exhausted, /<strong>0<\/strong>/);
    assert.match(exhausted, /data-urgency="critical"/);
    assert.match(exhausted, /Estoque estimado esgotado/);
    assert.match(exhausted, /Estoque esgotado</);
    uiNow = Date.parse("2026-10-27T09:00:00-03:00");
    const partial = render([{ ...record, total: 1.5, medication: { ...medication, intake: { amount: 2, unit: "comprimido" } } }]);
    assert.match(partial, /Estoque insuficiente</);
    assert.match(partial, /Estoque insuficiente para uma dose/);
    assert.doesNotMatch(partial, /Acaba em/);
    uiNow = Date.parse("2026-10-27T10:00:00-03:00");
    const unknown = render([{ ...record, medication: { ...medication, intake: undefined } }]);
    assert.match(unknown, /Quantidade por tomada não informada/);
    assert.doesNotMatch(unknown, /home-stock-coverage/);
    assert.match(unknown, /data-urgency="normal"/);
    const prn = render([{ ...record, medication: { ...medication, posology: { type: "free", instructions: "Se necessário" } } }]);
    assert.match(prn, /Uso se necessário · sem previsão/);
    assert.doesNotMatch(prn, /home-stock-coverage/);
  } finally { uiNow = null; }
});

test("scheduled closing balances calculate today's stock, with unconfirmed doses shown as scheduled instead of no entry", () => {
  const medication = { productForm: "Comprimido", intake: { amount: 1, unit: "comprimido", stockMode: "manual" }, dosage: { amount: 400, unit: "mg" }, stockPerDose: 1,
    posology: { type: "daily", timesPerDay: 2, times: ["10:00", "21:00"], notes: "" }, period: { type: "indefinite" } };
  const referenceAt = "2026-10-26T23:59:00-03:00";
  const record = item({ hasEntries: false, total: 0, lastRestockedAt: null, stockReferenceAt: null, medication,
    scheduledStockAdjustment: { quantity: 23, effectiveAt: referenceAt },
    medicationHistory: [{ effectiveAt: "2026-10-26T08:00:00-03:00", medication, unit: "unidade" }] });
  try {
    uiNow = Date.parse("2026-10-26T20:00:00-03:00");
    const html = render([record]);
    assert.match(html, /<strong>24<\/strong>/);
    assert.match(html, /Acaba em 12 dias</);
    assert.match(html, /Acaba em 07\/11</);
    assert.doesNotMatch(html, /saldo não informado/);
    openDetails = true;
    assert.match(render([record]), /Doses previstas até o saldo agendado/);
    assert.match(render([record]), /23 un\./);
    openDetails = false;
    const unknown = render([{ ...record, medication: { ...medication, intake: undefined } }]);
    assert.match(unknown, /saldo agendado/);
    assert.match(unknown, /23 un\./);
    assert.doesNotMatch(unknown, /saldo não informado|<small>estimadas<\/small>/);
  } finally { uiNow = null; openDetails = false; }
});

test("days of stock on home follow the dose quantity, daily frequency and weekly schedule", () => {
  const referenceAt = "2026-10-26T23:59:00-03:00";
  const medication = { productForm: "Comprimido", intake: { amount: 1, unit: "comprimido", stockMode: "manual" }, dosage: { amount: 400, unit: "mg" }, stockPerDose: 1,
    posology: { type: "daily", timesPerDay: 1, times: ["10:00"], notes: "" }, period: { type: "indefinite" } };
  const cases = [
    [medication, 5],
    [{ ...medication, intake: { amount: 2, unit: "comprimido" } }, 2],
    [{ ...medication, posology: { ...medication.posology, timesPerDay: 2, times: ["10:00", "21:00"] } }, 2],
    [{ ...medication, posology: { ...medication.posology, type: "weekly", daysOfWeek: [1, 3, 5] } }, 13],
  ];
  try {
    uiNow = Date.parse("2026-10-27T09:00:00-03:00");
    for (const [details, days] of cases) {
      const html = render([item({ total: 6, stockReferenceAt: referenceAt, medication: details,
        medicationHistory: [{ effectiveAt: referenceAt, medication: details, unit: "unidade" }] })]);
      assert.match(html, new RegExp(`data-slot="home-stock-coverage">Acaba em ${days} dias</strong>`));
    }
  } finally { uiNow = null; }
});

test("home sorts fewest remaining days first, preserving ties and putting unknown forecasts last", () => {
  const referenceAt = "2026-10-26T23:59:00-03:00";
  const record = (name, total, details = {}) => {
    const medication = { productForm: "Comprimido", intake: { amount: 1, unit: "comprimido", stockMode: "manual" }, dosage: { amount: 400, unit: "mg" }, stockPerDose: 1,
      posology: { type: "daily", timesPerDay: 1, times: ["10:00"], notes: "" },
      period: { type: "indefinite" }, ...details };
    return item({ id: name, name, total, stockReferenceAt: referenceAt, medication,
      medicationHistory: [{ effectiveAt: referenceAt, medication, unit: "unidade" }] });
  };
  const items = [
    record("Sem previsão", 20, { intake: undefined }),
    record("Três dias", 6, { intake: { amount: 2, unit: "comprimido" } }),
    record("Esgotado", 0),
    record("Seis dias", 6),
    record("Mesmo prazo", 3),
    record("Se necessário", 40, { posology: { type: "free", instructions: "Se necessário" } }),
  ];
  const before = JSON.stringify(items);
  const names = () => [...render(items).matchAll(/<h3><button[^>]*>([^<]+)<\/button>/g)].map((match) => match[1]);
  try {
    uiNow = null;
    assert.deepEqual(names(), items.map((entry) => entry.name));
    uiNow = Date.parse("2026-10-27T09:00:00-03:00");
    assert.deepEqual(names(), ["Esgotado", "Três dias", "Mesmo prazo", "Seis dias", "Sem previsão", "Se necessário"]);
    assert.equal(JSON.stringify(items), before);
  } finally { uiNow = null; }
});

test("manual stock never gets a forecast or a shortage warning even when its recorded balance is zero", () => {
  try {
    uiNow = Date.parse("2026-10-27T21:00:00-03:00");
    for (const productForm of ["Creme", "Cápsula", "Solução", "Forma livre", undefined]) {
      const medication = { productForm, stockPerDose: 1,
        posology: { type: "daily", timesPerDay: 1, times: ["10:00"], notes: "Usar conforme orientação" },
        period: { type: "indefinite" }, dosage: { amount: 500, unit: "mg" } };
      const html = render([item({ total: 0, medication, stockReferenceAt: "2026-10-26T08:00:00-03:00" })]);
      assert.match(html, /<strong>0<\/strong>/);
      assert.doesNotMatch(html, /Acaba|esgotado|previsão|Confirme a quantidade|Alertas de reposição/i);
    }
  } finally { uiNow = null; }
});
