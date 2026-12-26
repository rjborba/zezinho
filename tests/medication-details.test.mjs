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
let submit;
let savedForm;
let uiNow = null;
let saveResult = { status: "success", message: "Medicamento atualizado." };
function load(path) {
  if (modules.has(path)) return modules.get(path);
  const source = readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const result = { exports: {} };
  runInThisContext(`(function(require, module, exports) { ${compiled}\n})`)((specifier) => {
    if (specifier === "@/lib/use-current-time") return { useCurrentTime: () => uiNow };
    if (specifier === "react") return { ...require("react"), useActionState: (action, initial) => { submit = action; return [initial, () => {}, false]; } };
    if (specifier === "@/app/actions") return { createItemAction() {}, updateItemAction: async (_previous, data) => { savedForm = data; return saveResult; }, setItemArchivedAction() {} };
    if (specifier === "react-dom") return { ...require("react-dom"), useFormStatus: () => ({ pending: false }) };
    if (specifier.startsWith("@/lib/")) return load(`${specifier.slice(2)}.ts`);
    if (specifier.startsWith("@/components/")) return load(`${specifier.slice(2)}.tsx`);
    return require(specifier);
  }, result, result.exports);
  modules.set(path, result.exports);
  return result.exports;
}

const { medicationEditFormData } = load("lib/medication-edit-form.ts");
const { parseCatalogForm } = load("lib/catalog-validation.ts");
const { ItemForm } = load("components/item-form.tsx");
const { ItemRow } = load("components/item-row.tsx");
const { MedicationDetailsDialog } = load("components/medication-details-dialog.tsx");
const { MedicationCalculatedStock } = load("components/medication-calculated-stock.tsx");
const item = {
  id: "association", name: "Associação", kind: "medicamento", unit: "unidade", requiresSpecialControl: true,
  lastRestockedAt: null, archivedAt: null,
  medication: {
    otherNames: ["Marca A", "Marca B"], stockPerDose: 0.5,
    dosage: { components: [{ ingredient: "Ingrediente A", amount: 400, unit: "mg" }, { ingredient: "Ingrediente B", amount: 80, unit: "mg" }] },
    posology: { type: "weekly", timesPerDay: 2, times: ["08:00", "20:00"], daysOfWeek: [1, 3, 5], notes: "Orientação existente" },
    administrationRoute: "outra", customRoute: "Via existente", period: { type: "range", startDate: "2026-10-01", endDate: "2026-12-31" },
  },
};
const form = (fields) => {
  const result = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    for (const entry of Array.isArray(value) ? value : [value]) result.append(key, entry);
  }
  return result;
};
function parse(section, fields, record = item) {
  const result = parseCatalogForm(medicationEditFormData(record, section, form(fields)));
  assert.ok("data" in result, JSON.stringify(result));
  return result.data;
}

test("section saves preserve untouched medication values, repeated fields and record identity", () => {
  const before = JSON.stringify(item);
  const saved = parse("name", { name: "Novo nome", itemId: "other-id", kind: "item", unit: "ml", requiresSpecialControl: "false" });
  assert.equal(saved.name, "Novo nome");
  assert.equal(saved.unit, "unidade");
  assert.equal(saved.requires_special_control, true);
  assert.deepEqual(saved.medication, item.medication);
  assert.equal(medicationEditFormData(item, "name", form({ name: "Novo nome", itemId: "other-id" })).get("itemId"), item.id);
  assert.equal(JSON.stringify(item), before);
});

test("section saves can clear brand names, uncheck control and replace schedule and date variants", () => {
  assert.deepEqual(parse("names", { otherNames: [""] }).medication.otherNames, []);
  assert.deepEqual(parse("names", { otherNames: ["Nova marca", "Outra marca"] }).medication.otherNames, ["Nova marca", "Outra marca"]);
  assert.equal(parse("specialControl", { requiresSpecialControl: "false" }).requires_special_control, false);
  const free = parse("posology", { posologyType: "free", posologyInstructions: "Se necessário" });
  assert.deepEqual(free.medication.posology, { type: "free", instructions: "Se necessário" });
  assert.deepEqual(free.medication.dosage, item.medication.dosage);
  assert.deepEqual(parse("period", { periodType: "indefinite" }).medication.period, { type: "indefinite" });
  assert.equal(parse("route", { administrationRoute: "oral" }).medication.customRoute, "");
});

test("dosage and stock editors replace only their own fields", () => {
  const dosage = parse("dosage", { dosageIngredient: [""], dosageAmount: ["10"], dosageUnit: ["ml"], customDosageUnit: [""] });
  assert.deepEqual(dosage.medication.dosage, { components: [{ amount: 10, unit: "ml" }] });
  assert.equal(dosage.medication.stockPerDose, 0.5);
  const stock = parse("stock", { unit: "ml", stockPerDose: "2.5" });
  assert.equal(stock.unit, "ml");
  assert.equal(stock.medication.stockPerDose, 2.5);
  assert.deepEqual(stock.medication.dosage, item.medication.dosage);
});

test("edits preserve unconfigured stock without forcing a mapping on a name change", () => {
  const legacy = { ...item, medication: { ...item.medication, stockPerDose: undefined } };
  const html = renderToStaticMarkup(createElement(ItemForm, { item: legacy, section: "name" }));
  assert.doesNotMatch(html, /name="stockPerDose"/);
  const data = medicationEditFormData(legacy, "name", form({ name: "Novo nome", unit: "ml", stockPerDose: "1" }));
  assert.equal(data.get("unit"), "unidade");
  assert.equal(data.has("stockPerDose"), false);
  assert.ok("error" in parseCatalogForm(data));
  const saved = parseCatalogForm(data, { preserveMissingStock: true });
  assert.equal(saved.data.medication.stockPerDose, undefined);
});

test("section edits retain form, manual loss and intake, even when changing strength", () => {
  const intake = { amount: 0.25, unit: "comprimido", stockMode: "manual" };
  const record = { ...item, medication: { ...item.medication, productForm: "Comprimido", intake } };
  const saved = parse("dosage", { dosageIngredient: "", dosageAmount: "7", dosageUnit: "mg", customDosageUnit: "" }, record);
  assert.deepEqual(saved.medication.intake, intake);
  assert.equal(saved.medication.productForm, "Comprimido");
  assert.equal(saved.medication.stockPerDose, 0.5);
  const changed = parse("stock", { intakeUnit: "comprimido", intakeAmount: "0.75", unit: "unidade", stockMode: "same" }, record);
  assert.equal(changed.medication.stockPerDose, 0.75);
  assert.deepEqual(changed.medication.posology, item.medication.posology);
});

test("medication creation groups concentration before intake, then schedule and optional balance", () => {
  const html = renderToStaticMarkup(createElement(ItemForm, { kind: "medicamento" }));
  const fields = ["name", "productForm", "dosageIngredient", "dosageAmount", "intakeAmount", "posologyType", "periodType", "initialStock"];
  let previous = -1;
  for (const name of fields) {
    const index = html.indexOf('name="' + name + '"');
    assert.ok(index > previous, name);
    previous = index;
  }
});

test("section editors expose only the chosen inputs and medication rows open details", () => {
  for (const [section, visible, hidden] of [["name", "name", "stockPerDose"], ["stock", "stockPerDose", "name"], ["route", "administrationRoute", "periodType"], ["dosage", "dosageAmount", "timesPerDay"], ["posology", "timesPerDay", "administrationRoute"], ["period", "periodType", "dosageAmount"]]) {
    const html = renderToStaticMarkup(createElement(ItemForm, { item, section }));
    assert.ok(html.includes(`name="${visible}"`), section);
    assert.ok(!html.includes(`name="${hidden}"`), section);
  }
  const html = renderToStaticMarkup(createElement(ItemRow, { item }));
  assert.match(html, /aria-label="Ver detalhes de Associação" aria-haspopup="dialog"/);
  assert.doesNotMatch(html, /aria-label="Editar Associação"|class="medication-summary"/);
  assert.match(html, /aria-label="Arquivar Associação"/);
});

test("details start in view mode, including incomplete legacy records", () => {
  for (const record of [item, { ...item, medication: null }]) {
    const html = renderToStaticMarkup(createElement(MedicationDetailsDialog, { item: record, disabled: false, onClose() {} }));
    assert.match(html, /<dialog/);
    assert.match(html, /Editar posologia/);
    assert.doesNotMatch(html, /<form|<input|<select|<textarea/);
  }
});

test("agenda details retain the selected dose context without changing the current stock calculation", () => {
  const html = renderToStaticMarkup(createElement(MedicationDetailsDialog, {
    item, disabled: false, onClose() {}, doseContext: { date: "2026-10-27", time: "08:00" },
  }));
  assert.match(html, /aria-label="Dose selecionada"/);
  assert.match(html, /27 de outubro de 2026/);
  assert.match(html, /08:00 · Recife/);
  assert.match(html, /aria-label="Estoque calculado"/);
  assert.match(html, /Editar posologia/);
  assert.doesNotMatch(html, /<form/);
});

test("editor forms support a separate fixed footer without duplicate action buttons", () => {
  const html = renderToStaticMarkup(createElement(ItemForm, { item, section: "posology", formId: "medication-editor", hideActions: true }));
  assert.match(html, /<form id="medication-editor"/);
  assert.match(html, /name="timesPerDay"/);
  assert.doesNotMatch(html, /item-form-actions|Salvar alteração/);
});

test("saving a section submits the merged record, reports pending state, and returns to view only on success", async () => {
  const pending = [];
  const success = [];
  const render = () => renderToStaticMarkup(createElement(ItemForm, { item, section: "names", onPendingChange: (value) => pending.push(value), onSuccess: (value) => success.push(value) }));
  render();
  await submit({}, form({ otherNames: ["Nova marca"] }));
  assert.deepEqual(pending, [true, false]);
  assert.deepEqual(success, ["Medicamento atualizado."]);
  const saved = parseCatalogForm(savedForm);
  assert.ok("data" in saved);
  assert.deepEqual(saved.data.medication, { ...item.medication, otherNames: ["Nova marca"] });
  try {
    saveResult = { status: "error", message: "Não foi possível salvar." };
    render();
    assert.equal((await submit({}, form({ otherNames: ["Outra marca"] }))).status, "error");
    assert.deepEqual(success, ["Medicamento atualizado."]);
    assert.deepEqual(pending, [true, false, true, false]);
  } finally { saveResult = { status: "success", message: "Medicamento atualizado." }; }
});

const referenceAt = "2026-10-26T23:59:00-03:00";
function stockRecord(overrides = {}) {
  const medication = { ...item.medication, stockPerDose: 1,
    posology: { type: "daily", timesPerDay: 2, times: ["10:00", "21:00"], notes: "" }, period: { type: "indefinite" } };
  const record = { ...item, medication, total: 23, hasEntries: true, stockReferenceAt: referenceAt, ...overrides };
  return { ...record, medicationHistory: overrides.medicationHistory ?? [{ effectiveAt: referenceAt, medication: record.medication, unit: record.unit }] };
}
const renderStock = (record) => renderToStaticMarkup(createElement(MedicationCalculatedStock, { item: record }));

test("details show live calculated stock, remaining days and run-out date instead of the raw reference balance", () => {
  try {
    uiNow = null;
    assert.match(renderStock(stockRecord()), /Calculando estoque/);
    uiNow = Date.parse("2026-10-27T10:00:00-03:00");
    const html = renderStock(stockRecord());
    assert.match(html, /Saldo estimado agora/);
    assert.match(html, /<strong>22 un\.<\/strong>/);
    assert.match(html, /Acaba em 11 dias/);
    assert.match(html, /dateTime="2026-11-07">07\/11\/2026/);
    assert.doesNotMatch(html, /<strong>23 un\.<\/strong>/);
    uiNow = Date.parse("2026-10-27T21:00:00-03:00");
    assert.match(renderStock(stockRecord()), /<strong>21 un\.<\/strong>/);
    const details = renderToStaticMarkup(createElement(MedicationDetailsDialog, { item: stockRecord(), disabled: false, onClose() {} }));
    assert.match(details, /aria-label="Estoque calculado"/);
    assert.match(details, /<strong>21 un\.<\/strong>/);
    const empty = renderStock(stockRecord({ total: 1 }));
    assert.match(empty, /Estoque esgotado/);
    assert.match(empty, /<strong>0 un\.<\/strong>/);
    assert.match(empty, /data-urgency="critical"/);
    assert.match(empty, /Estoque estimado esgotado/);
  } finally { uiNow = null; }
});

test("stock detail distinguishes missing entries, unconfirmed consumption and as-needed use", () => {
  try {
    uiNow = Date.parse("2026-10-27T10:00:00-03:00");
    const noEntries = renderStock(stockRecord({ total: 0, hasEntries: false, stockReferenceAt: null }));
    assert.match(noEntries, /Registre uma entrada ou ajuste/);
    assert.doesNotMatch(noEntries, /Saldo estimado agora|Saldo de referência|Restam 0 dias/);
    const medication = stockRecord().medication;
    for (const details of [{ ...medication, stockPerDose: undefined }, { ...medication, posology: { type: "free", instructions: "Se necessário" } }]) {
      const html = renderStock(stockRecord({ medication: details, total: 4 }));
      assert.match(html, /Estimativa indisponível/);
      assert.match(html, /Saldo de referência: 4 un\./);
      assert.doesNotMatch(html, /Saldo estimado agora|Duração prevista/);
    }
  } finally { uiNow = null; }
});

test("stock details show the last available dose date and no future date for an incomplete dose", () => {
  try {
    uiNow = Date.parse("2026-10-27T09:00:00-03:00");
    const medication = { ...stockRecord().medication,
      posology: { type: "daily", timesPerDay: 1, times: ["10:00"], notes: "" } };
    const html = renderStock(stockRecord({ medication, total: 3 }));
    assert.match(html, /Acaba em 2 dias/);
    assert.match(html, /dateTime="2026-10-29">29\/10\/2026/);
    assert.doesNotMatch(html, /30\/10\/2026/);
    assert.match(renderStock(stockRecord({ medication, total: 2 })), /Acaba amanhã/);
    const lastTabletToday = renderStock(stockRecord({ medication, total: 1 }));
    assert.match(lastTabletToday, /Acaba hoje/);
    assert.match(lastTabletToday, /dateTime="2026-10-27">27\/10\/2026/);
    assert.doesNotMatch(lastTabletToday, /Acaba amanhã|28\/10\/2026/);
    uiNow = Date.parse("2026-10-27T10:00:00-03:00");
    const afterLastDose = renderStock(stockRecord({ medication, total: 1 }));
    assert.match(afterLastDose, /Estoque esgotado/);
    assert.match(afterLastDose, /<strong>0 un\.<\/strong>/);
    assert.doesNotMatch(afterLastDose, /Acaba hoje|Acaba amanhã/);
    uiNow = Date.parse("2026-10-27T09:00:00-03:00");
    const partial = renderStock(stockRecord({ medication, total: 0.5 }));
    assert.match(partial, /Estoque insuficiente/);
    assert.match(partial, /Estoque insuficiente para uma dose/);
    assert.doesNotMatch(partial, /Acaba em|Estoque estimado esgotado/);
  } finally { uiNow = null; }
});

test("details retain schedule history and today's scheduled balance when calculating current stock", () => {
  try {
    const old = stockRecord().medication;
    const changed = { ...old, stockPerDose: 2, posology: { ...old.posology, timesPerDay: 1, times: ["18:00"] } };
    uiNow = Date.parse("2026-10-27T19:00:00-03:00");
    assert.match(renderStock(stockRecord({ medication: changed, medicationHistory: [
      { effectiveAt: referenceAt, medication: old, unit: "unidade" },
      { effectiveAt: "2026-10-27T15:00:00-03:00", medication: changed, unit: "unidade" },
    ] })), /<strong>20 un\.<\/strong>/);
    uiNow = Date.parse("2026-10-26T20:00:00-03:00");
    const scheduled = renderStock(stockRecord({ total: 0, hasEntries: false, stockReferenceAt: null,
      scheduledStockAdjustment: { quantity: 23, effectiveAt: referenceAt },
      medicationHistory: [{ effectiveAt: "2026-10-26T08:00:00-03:00", medication: old, unit: "unidade" }],
    }));
    assert.match(scheduled, /<strong>24 un\.<\/strong>/);
    assert.match(scheduled, /Projeção com base no saldo agendado/);
  } finally { uiNow = null; }
});

test("the list flags missing consumption, and retains the final day in Recife", () => {
  try {
    uiNow = Date.parse("2027-01-01T02:59:59Z");
    const legacy = { ...item, medication: { ...item.medication, stockPerDose: undefined } };
    const row = () => renderToStaticMarkup(createElement(ItemRow, { item: legacy }));
    assert.match(row(), /Confirme a quantidade por tomada/);
    assert.match(row(), /Termina hoje/);
    uiNow += 1000;
    assert.match(row(), /Encerrado/);
  } finally { uiNow = null; }
});

test("a legacy stock confirmation does not invent missing schedule times", () => {
  const legacy = { ...item, medication: { ...item.medication, stockPerDose: undefined,
    posology: { type: "daily", timesPerDay: 1, notes: "Horários pendentes" } } };
  const data = medicationEditFormData(legacy, "stock", form({ unit: "unidade", stockPerDose: "0.5" }));
  assert.ok("error" in parseCatalogForm(data));
  assert.equal(data.get("preserveMissingTimes"), "true");
  const saved = parseCatalogForm(data, { preserveMissingTimes: true });
  assert.deepEqual(saved.data.medication.posology, legacy.medication.posology);
  assert.equal(saved.data.medication.stockPerDose, 0.5);
  const change = medicationEditFormData(legacy, "posology", form({ posologyType: "daily", timesPerDay: "1" }));
  assert.equal(change.has("preserveMissingTimes"), false);
});

test("manual loss is never presented as the administered amount in agenda details", () => {
  const medication = { ...item.medication, stockPerDose: 1, intake: { amount: 0.5, unit: "comprimido", stockMode: "manual" } };
  const html = renderToStaticMarkup(createElement(MedicationDetailsDialog, {
    item: { ...item, medication }, disabled: false, onClose() {}, doseContext: { date: "2026-10-27", time: "08:00" },
  }));
  assert.match(html, /0,5 comprimido por tomada/);
  assert.match(html, /Desconto manual/);
});

const renderEditor = (productForm, unit, section = "posology") => renderToStaticMarkup(createElement(ItemForm, {
  item: { ...item, medication: { ...item.medication, productForm, intake: { amount: 0.5, unit, stockMode: "same" } } },
  section,
}));

test("creation offers structured and custom forms with no suggested intake or regimen", () => {
  const html = renderToStaticMarkup(createElement(ItemForm, { kind: "medicamento" }));
  assert.match(html, /<select[^>]*name="productForm"[^>]*required/);
  assert.match(html, /Outra forma/);
  for (const field of ["intakeUnit", "posologyType", "periodType", "dosageUnit", "unit"]) {
    assert.match(html, new RegExp('<select[^>]*name="' + field + '"[^>]*required[^>]*><option[^>]*value=""[^>]*selected'));
  }
});

test("association editors use a suffix for exact equivalents and allow a prescribed exception", () => {
  for (const [productForm, unit] of [["Comprimido", "comprimido"], ["CÁPSULAS", "cápsula"], ["capsula", "cápsula"]]) {
    for (const section of ["posology", "stock"]) {
      const html = renderEditor(productForm, unit, section);
      assert.match(html, new RegExp('<input type="hidden" name="intakeUnit" value="' + unit + '"'));
      assert.doesNotMatch(html, /<select[^>]*name="intakeUnit"/);
      assert.match(html, /Usar unidade diferente/);
      assert.match(html, /name="intakeAmount"[^>]*value="0.5"/);
    }
  }
});

test("ambiguous, absent and custom forms never infer an administration unit", () => {
  for (const value of [undefined, "Solução", "comprimido ou solução", "Mistura especial"]) {
    assert.match(renderEditor(value, "mL"), /<select[^>]*name="intakeUnit".*?<option[^>]*selected="">mL</);
  }
  const html = renderEditor("Cápsula", "comprimido");
  assert.match(html, /difere da forma/);
  assert.match(html, /<option[^>]*selected="">comprimido</);
});

test("form changes require confirmation and preserve fractional intake, discard and association", () => {
  const intake = { amount: 0.25, unit: "comprimido", stockMode: "manual" };
  const medication = { ...item.medication, productForm: "  Comprimido XR  ", intake };
  const record = { ...item, medication };
  assert.deepEqual(parse("name", { name: "Outro nome" }, record).medication, medication);
  assert.match(renderEditor(medication.productForm, intake.unit, "form"), /value="  Comprimido XR  "/);
  const change = { productForm: "Cápsula", unit: "ml", stockMode: "same", intakeUnit: "cápsula" };
  assert.match(parseCatalogForm(medicationEditFormData(record, "form", form(change))).error, /Confirme/);
  const saved = parse("form", { ...change, confirmForm: "true" }, record);
  assert.equal(saved.unit, item.unit);
  assert.deepEqual(saved.medication, { ...medication, productForm: change.productForm });
});

test("medication forms use the shared accessible Tailwind controls and dialog surface", () => {
  const html = renderToStaticMarkup(createElement(ItemForm, { item, section: "posology" }));
  for (const slot of ["field", "label", "input", "native-select", "textarea", "button", "card"]) {
    assert.ok(html.includes('data-slot="' + slot + '"'), slot);
  }
  const dialog = renderToStaticMarkup(createElement(MedicationDetailsDialog, { item, onClose() {} }));
  assert.match(dialog, /<dialog[^>]*data-slot="dialog"[^>]*aria-labelledby/);
  assert.match(dialog, /overscroll-contain/);
});

test("a blank custom label cannot erase a form and new values respect the length limit", () => {
  const record = { ...item, medication: { ...item.medication, productForm: "Solução" } };
  for (const productForm of ["   ", "a".repeat(61)]) {
    const data = medicationEditFormData(record, "form", form({ productForm, confirmForm: "true" }));
    assert.match(parseCatalogForm(data).error, /forma/);
  }
  const cleared = parse("form", { productForm: "", confirmForm: "true" }, record);
  assert.equal(cleared.medication.productForm, undefined);
});

test("a saved form mismatch stays visible outside the editor until the prescription is reconciled", () => {
  const record = { ...item, medication: { ...item.medication, productForm: "Cápsula", intake: { amount: 0.5, unit: "comprimido", stockMode: "same" } } };
  const html = renderToStaticMarkup(createElement(MedicationDetailsDialog, { item: record, onClose() {} }));
  assert.match(html, /Unidade registrada diferente da forma/);
  assert.match(html, /0,5 comprimido por tomada/);
});
