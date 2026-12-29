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
let clockRefreshes = 0;
let saveResult = { status: "success", message: "Medicamento atualizado." };
function load(path) {
  if (modules.has(path)) return modules.get(path);
  const source = readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const result = { exports: {} };
  runInThisContext(`(function(require, module, exports) { ${compiled}\n})`)((specifier) => {
    if (specifier === "@/lib/use-current-time") return { useCurrentTime: () => uiNow, refreshCurrentTime() { clockRefreshes += 1; } };
    if (specifier === "react") return { ...require("react"), useActionState: (action, initial) => { submit = action; return [initial, () => {}, false]; } };
    if (specifier === "@/app/actions") return { createItemAction() {}, updateItemAction: async (_previous, data) => { savedForm = data; return saveResult; }, updateStockBalanceAction: async (_previous, data) => { savedForm = data; return saveResult; }, setItemArchivedAction() {} };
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
const { MedicationSummary } = load("components/medication-summary.tsx");
const { MedicationCalendar } = load("components/medication-calendar.tsx");
const { MedicationCalculatedStock } = load("components/medication-calculated-stock.tsx");
const item = {
  id: "association", name: "Associação", kind: "medicamento", unit: "unidade", requiresSpecialControl: true,
  lastRestockedAt: null, archivedAt: null,
  medication: {
    productForm: "Comprimido", otherNames: ["Marca A", "Marca B"],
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

test("dosage removal requires confirmation and leaves missing intake intact", () => {
  const fields = { dosageIngredient: [""], dosageAmount: ["10"], dosageUnit: ["mg"], customDosageUnit: [""] };
  assert.match(parseCatalogForm(medicationEditFormData(item, "dosage", form(fields))).error, /Confirme/);
  const dosage = parse("dosage", { ...fields, confirmRemoval: "true" });
  assert.deepEqual(dosage.medication.dosage, { components: [{ amount: 10, unit: "mg" }] });
  assert.equal(dosage.medication.intake, undefined);
});

test("edits preserve unconfigured stock without forcing a mapping on a name change", () => {
  const legacy = { ...item, medication: { ...item.medication, stockPerDose: undefined } };
  const html = renderToStaticMarkup(createElement(ItemForm, { item: legacy, section: "name" }));
  assert.doesNotMatch(html, /name="stockPerDose"/);
  const data = medicationEditFormData(legacy, "name", form({ name: "Novo nome", unit: "ml", stockPerDose: "1" }));
  assert.equal(data.get("unit"), "unidade");
  assert.equal(data.has("stockPerDose"), false);
  const saved = parseCatalogForm(data);
  assert.equal(saved.data.medication.stockPerDose, undefined);
});

test("section edits strip retired keys from new writes while preserving the source snapshot", () => {
  const intake = { amount: 0.25, unit: "comprimido" };
  const medication = { ...item.medication, intake: { ...intake, stockMode: "manual" },
    stockPerDose: 2, stockReviewRequired: true };
  const record = { ...item, medication };
  const before = JSON.stringify(medication);
  const data = medicationEditFormData(record, "name", form({ name: "Novo nome" }));
  assert.equal(data.get("previousMedication"), before);
  assert.deepEqual(parseCatalogForm(data).data.medication, { ...item.medication, intake });
  assert.equal(JSON.stringify(medication), before);
  const changes = { posologyType: "weekly", timesPerDay: "2", doseTimes: ["08:00", "20:00"], daysOfWeek: [1, 3, 5],
    posologyNotes: "Orientação existente", intakeAmount: "0.75", stockMode: "manual", stockPerDose: "2" };
  const changed = parse("posology", changes, record);
  assert.deepEqual(changed.medication, { ...item.medication, intake: { ...intake, amount: 0.75 } });
});

test("creation starts with identification and no extra application or concentration fields", () => {
  const html = renderToStaticMarkup(createElement(ItemForm, { kind: "medicamento" }));
  assert.doesNotMatch(html, /name="(intakeAmount|dosageIngredient|initialStock|stockPerDose)"/);
  assert.ok(html.indexOf('name="productForm"') < html.indexOf('name="posologyType"'));
});

test("section editors expose only the chosen inputs and medication rows open details", () => {
  for (const [section, visible, hidden] of [["name", "name", "stockPerDose"], ["route", "administrationRoute", "periodType"], ["dosage", "dosageAmount", "timesPerDay"], ["posology", "timesPerDay", "administrationRoute"], ["period", "periodType", "dosageAmount"]]) {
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
  assert.match(html, /aria-label="Saldo"/);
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
  const medication = { ...item.medication, stockPerDose: 1, intake: { unit: "comprimido", amount: 1, stockMode: "manual" },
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
    assert.match(details, /aria-label="Saldo"/);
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
    assert.match(noEntries, /Informe o saldo contado/);
    assert.doesNotMatch(noEntries, /Saldo estimado agora|Saldo de referência|Restam 0 dias/);
    const medication = stockRecord().medication;
    for (const details of [{ ...medication, intake: undefined }, { ...medication, posology: { type: "free", instructions: "Se necessário" } }]) {
      const html = renderStock(stockRecord({ medication: details, total: 4 }));
      assert.match(html, /Sem estimativa de estoque/);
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

test("details distinguish the estimate carried from a regimen change and the scheduled balance", () => {
  try {
    const old = stockRecord().medication;
    const changed = { ...old, intake: { amount: 2, unit: "comprimido" }, posology: { ...old.posology, timesPerDay: 1, times: ["18:00"] } };
    uiNow = Date.parse("2026-10-27T19:00:00-03:00");
    assert.match(renderStock(stockRecord({ medication: changed, projectionCheckpoints: [
      { effectiveAt: "2026-10-27T15:00:00-03:00", quantity: 22, stockReferenceAt: referenceAt, stockReferenceQuantity: 23, unit: "unidade" },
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
    assert.match(row(), /Quantidade por dose não informada/);
    assert.match(row(), /Termina hoje/);
    uiNow += 1000;
    assert.match(row(), /Encerrado/);
  } finally { uiNow = null; }
});

test("an unrelated edit keeps missing times and a legacy discount does not become an intake", () => {
  const legacy = { ...item, medication: { ...item.medication, stockPerDose: 2,
    posology: { type: "daily", timesPerDay: 1, notes: "Horários pendentes" } } };
  const data = medicationEditFormData(legacy, "name", form({ name: "Renomeado" }));
  assert.ok("error" in parseCatalogForm(data));
  assert.equal(data.get("preserveMissingTimes"), "true");
  const saved = parseCatalogForm(data, { preserveMissingTimes: true });
  assert.deepEqual(saved.data.medication, { ...item.medication, posology: legacy.medication.posology });
  const change = medicationEditFormData(legacy, "posology", form({ posologyType: "daily", timesPerDay: "1",
    doseTimes: "09:00", intakeAmount: "0.5" }));
  assert.equal(parseCatalogForm(change).data.medication.intake.amount, 0.5);
});

test("obsolete deductions are absent from agenda details", () => {
  const medication = { ...item.medication, stockPerDose: 1, intake: { amount: 0.5, unit: "comprimido", stockMode: "manual" } };
  const html = renderToStaticMarkup(createElement(MedicationDetailsDialog, {
    item: { ...item, medication }, disabled: false, onClose() {}, doseContext: { date: "2026-10-27", time: "08:00" },
  }));
  assert.match(html, /0,5 comprimido/);
  assert.doesNotMatch(html, /Desconto|Revisar e confirmar/);
});

const renderEditor = (productForm, unit, section = "posology") => renderToStaticMarkup(createElement(ItemForm, {
  item: { ...item, medication: { ...item.medication, productForm, intake: { amount: 0.5, unit, stockMode: "same" } } },
  section,
}));

test("creation offers structured and custom forms with no suggested intake or regimen", () => {
  const html = renderToStaticMarkup(createElement(ItemForm, { kind: "medicamento" }));
  assert.match(html, /<select[^>]*name="productForm"[^>]*required/);
  assert.match(html, /Outra forma/);
  for (const field of ["posologyType", "periodType", "unit"]) {
    assert.match(html, new RegExp('<select[^>]*name="' + field + '"[^>]*required[^>]*><option[^>]*value=""[^>]*selected'));
  }
});

test("only a known tablet or an explicit intake without a conflicting form opens the tablet editor", () => {
  for (const productForm of ["Comprimido", undefined, " COMPRIMIDOS "]) {
    const html = renderEditor(productForm, "comprimido");
    assert.match(html, /name="intakeAmount"[^>]*value="0.5"/);
    assert.doesNotMatch(html, /name="intakeUnit"/);
  }
  for (const value of ["Cápsula", "Solução", "comprimido ou solução", "Mistura especial"]) {
    assert.doesNotMatch(renderEditor(value, "comprimido"), /name="(intakeAmount|stockPerDose|intakeUnit)"/);
  }
  assert.doesNotMatch(renderEditor(undefined, "mL"), /name="intakeAmount"/);
  const wrongUnit = renderEditor("Comprimido", "mL");
  assert.match(wrongUnit, /name="intakeAmount"/);
  assert.match(wrongUnit, /name="intakeAmount"[^>]*value=""/);
});

test("form changes require confirmation and preserve fractional intake and association", () => {
  const intake = { amount: 0.25, unit: "comprimido" };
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
  assert.match(html, /0,5 comprimido/);
});

test("non-tablet editors omit automatic fields, retain legacy values and show the manual balance", () => {
  const intake = { amount: 5, unit: "mL" };
  const medication = { ...item.medication, productForm: "Solução", intake: { ...intake, stockMode: "manual" } };
  const record = { ...item, unit: "ml", total: 17, hasEntries: true, medication };
  const html = renderToStaticMarkup(createElement(ItemForm, { item: record, section: "posology" }));
  assert.match(html, /name="posologyNotes"/);
  assert.doesNotMatch(html, /name="(intakeAmount|intakeUnit|stockMode|stockPerDose|unit)"|Desconto/);
  const saved = parse("posology", { posologyType: "free", posologyInstructions: "Aplicar conforme orientação" }, record);
  assert.deepEqual(saved.medication, { ...medication, intake, posology: { type: "free", instructions: "Aplicar conforme orientação" } });
  assert.equal(saved.unit, "ml");
  const details = renderToStaticMarkup(createElement(MedicationDetailsDialog, { item: record, onClose() {} }));
  assert.doesNotMatch(details, /Estoque calculado|Estoque por dose|Confirme a quantidade|previsão/i);
  assert.match(details, /17 ml/);
});

test("tablet concentration starts collapsed, existing combinations and old units stay visible", () => {
  const render = (dosage) => renderToStaticMarkup(createElement(ItemForm, {
    item: { ...item, medication: { ...item.medication, productForm: "Comprimido", dosage } }, section: "dosage",
  }));
  assert.match(render(undefined), /Tem mais de um princípio ativo\?/);
  assert.doesNotMatch(render(undefined), /name="dosageAmount"|Adicionar princípio ativo/);
  const association = render(item.medication.dosage);
  assert.match(association, /checked=""/);
  assert.equal(association.match(/name="dosageAmount"/g).length, 2);
  assert.match(render({ amount: 7, unit: "UI/mL" }), /UI\/mL/);
});

test("a confirmed form correction uses the existing tablet intake", () => {
  const medication = { ...item.medication, productForm: "Creme", intake: { amount: 0.5, unit: "comprimido", stockMode: "same" } };
  const record = { ...item, medication };
  const saved = parse("form", { productForm: "Comprimido", confirmForm: "true" }, record);
  assert.deepEqual(saved.medication.intake, { amount: 0.5, unit: "comprimido" });
  assert.equal("stockReviewRequired" in saved.medication, false);
  assert.equal(load("lib/medication-stock.ts").medicationStockPerDose(saved.medication, saved.unit).quantity, 0.5);
});

test("ordinary tablet posology has one amount, no separate stock editor or initial balance", () => {
  const record = { ...item, medication: { ...item.medication, productForm: "Comprimido",
    stockPerDose: undefined, intake: { amount: 0.5, unit: "comprimido", stockMode: "tablet" } } };
  const html = renderToStaticMarkup(createElement(ItemForm, { item: record, section: "posology" }));
  assert.match(html, /name="intakeAmount"/);
  assert.doesNotMatch(html, /name="stockPerDose"|>Estoque<|name="initialStock"|name="intakeUnit"/);
  assert.doesNotMatch(html, /descarte|confirmMapping|stockMode|Revisar e confirmar/i);
  const details = renderToStaticMarkup(createElement(MedicationDetailsDialog, { item: record, onClose() {} }));
  assert.doesNotMatch(details, /Estoque por dose|Confirme a quantidade/);
  const create = renderToStaticMarkup(createElement(ItemForm, { kind: "medicamento" }));
  assert.doesNotMatch(create, /name="initialStock"|>Estoque</);
});

test("schedule-only edits preserve missing or divergent intake without inventing an amount", () => {
  for (const intake of [undefined, { amount: 5, unit: "mg" }, { amount: 0.25, unit: "comprimido" }]) {
    const medication = { ...item.medication, dosage: { amount: 9, unit: "UI/mL" }, ...(intake ? { intake } : {}) };
    const record = { ...item, medication: { ...medication, stockPerDose: 2, stockReviewRequired: true } };
    const changes = { posologyType: "daily", timesPerDay: "1", doseTimes: "13:00", posologyNotes: "Texto livre" };
    const saved = parse("posology", changes, record);
    assert.deepEqual(saved.medication, { ...medication, posology: { type: "daily", timesPerDay: 1, times: ["13:00"], notes: "Texto livre" } });
    const updated = parse("posology", { ...changes, intakeAmount: "0.5" }, record);
    assert.equal(load("lib/medication-stock.ts").medicationStockPerDose(updated.medication, saved.unit).quantity, 0.5);
  }
});

test("legacy tablets in mL can edit posology without converting stock units", () => {
  const intake = { amount: 0.25, unit: "comprimido" };
  const medication = { ...item.medication, intake: { ...intake, stockMode: "manual" }, stockPerDose: 25 };
  const record = { ...item, medication, unit: "ml" };
  const changed = parse("form", { productForm: "Creme", confirmForm: "true" }, record);
  assert.equal(changed.unit, "ml");
  assert.deepEqual(changed.medication, { ...item.medication, intake, productForm: "Creme" });
  const changes = { posologyType: "free", posologyInstructions: "Orientação", intakeAmount: "1" };
  const data = medicationEditFormData(record, "posology", form(changes));
  const saved = parseCatalogForm(data).data;
  assert.deepEqual(saved.medication.intake, { amount: 1, unit: "comprimido" });
  assert.equal(saved.unit, "ml");
  assert.equal(load("lib/medication-stock.ts").medicationStockPerDose(saved.medication, saved.unit), null);
  data.set("unit", "unidade");
  assert.ok("error" in parseCatalogForm(data));
});

test("saving an unchanged legacy concentration keeps its scalar representation", () => {
  const dosage = { amount: 7, unit: "UI/mL" };
  const record = { ...item, medication: { ...item.medication, dosage } };
  const saved = parse("dosage", { dosageIngredient: "", dosageAmount: "7", dosageUnit: "UI/mL", customDosageUnit: "" }, record);
  assert.deepEqual(saved.medication, record.medication);
});

test("legacy tablets can save a fractional intake while keeping existing unspecified times", () => {
  const posology = { type: "daily", timesPerDay: 2, notes: "Horários a confirmar" };
  const medication = { ...item.medication, posology, intake: { amount: 0.5, unit: "comprimido", stockMode: "manual" } };
  const record = { ...item, medication };
  const html = renderToStaticMarkup(createElement(ItemForm, { item: record, section: "posology" }));
  assert.doesNotMatch(html, /name="doseTimes"[^>]*required/);
  const changes = { posologyType: "daily", timesPerDay: "2", doseTimes: ["", ""], posologyNotes: posology.notes,
    intakeAmount: "0.25" };
  assert.deepEqual(parse("posology", changes, record).medication,
    { ...medication, intake: { unit: "comprimido", amount: 0.25 } });
  for (const invalid of [{ ...changes, doseTimes: ["09:00", ""] }, { ...changes, timesPerDay: "1", doseTimes: [""] }]) {
    assert.match(parseCatalogForm(medicationEditFormData(record, "posology", form(invalid))).error, /horário/);
  }
});

test("details show an unknown intake even when a legacy deduction is present", () => {
  const record = { ...item, medication: { ...item.medication, stockPerDose: 0.5 } };
  const html = renderToStaticMarkup(createElement(MedicationDetailsDialog, { item: record, onClose() {} }));
  assert.match(html, /Quantidade por dose não informada/);
  assert.doesNotMatch(html, /Desconto registrado|0,5 comprimido/);
});

test("posology edits omit the physical count field", () => {
  const record = stockRecord();
  const html = renderToStaticMarkup(createElement(ItemForm, { item: record, section: "posology" }));
  assert.doesNotMatch(html, /name="stockAdjustment"|name="balance"/);
  assert.equal(medicationEditFormData(record, "posology", form({ stockAdjustment: "3" })).has("stockAdjustment"), false);
});

test("the separate count starts empty, explains its effect and refreshes the clock", async () => {
  const record = stockRecord();
  const { StockBalanceForm } = load("components/stock-balance-form.tsx");
  const render = (item) => renderToStaticMarkup(createElement(StockBalanceForm, {
    item, formId: "test-balance", onPendingChange() {}, onSuccess() {},
  }));
  const html = render(record);
  const input = html.match(/<input [^>]*name="balance"[^>]*>/)?.[0];
  assert.ok(input);
  assert.match(input, /inputMode="decimal"/i);
  assert.match(input, /required/);
  assert.match(input, /value=""/);
  assert.match(html, /Não confirma/);
  assert.match(render({ ...record, unit: "gotas" }), /inputMode="numeric"/i);
  const previousRefreshes = clockRefreshes;
  await submit({}, form({ balance: "0" }));
  assert.equal(savedForm.get("balance"), "0");
  assert.equal(clockRefreshes, previousRefreshes + 1);
});

test("historical gaps show an estimate and a future unestimable change offers a physical count", () => {
  try {
    uiNow = Date.parse("2026-10-28T11:00:00-03:00");
    const record = stockRecord();
    record.medicationHistory = [
      { effectiveAt: referenceAt, medication: { ...record.medication, intake: undefined }, unit: record.unit },
      { effectiveAt: "2026-10-27T15:00:00-03:00", medication: record.medication, unit: record.unit },
    ];
    const render = (item) => renderToStaticMarkup(createElement(MedicationDetailsDialog, { item, disabled: false, onClose() {} }));
    const html = render(record);
    assert.match(html, /Estimativa pela posologia atual desde o último saldo informado/);
    assert.match(html, /aria-label="Editar saldo"/);
    const blocked = render({ ...record, projectionCheckpoints: [{
      effectiveAt: "2026-10-27T15:00:00-03:00", quantity: null, stockReferenceAt: referenceAt, stockReferenceQuantity: 23, unit: "unidade",
    }] });
    assert.match(blocked, /última mudança de posologia/);
    assert.match(blocked, /aria-label="Editar saldo"/);
  } finally {
    uiNow = null;
  }
});

test("agenda uses current Recife stock on every dose card, independently of its time", () => {
  const tablet = {
    ...item, hasEntries: true, total: 10, stockReferenceAt: "2026-10-27T08:00:00-03:00",
    medication: { ...item.medication, dosage: { amount: 25, unit: "mg" },
      intake: { amount: 1, unit: "comprimido" }, period: { type: "indefinite" },
      posology: { type: "daily", timesPerDay: 2, times: ["09:00", "21:00"], notes: "" } },
  };
  const projected = { ...tablet, projectionCheckpoints: [{
    effectiveAt: "2026-10-27T08:30:00-03:00", quantity: 8, unit: "unidade",
    stockReferenceAt: tablet.stockReferenceAt, stockReferenceQuantity: 10,
  }] };
  const render = (record = tablet) => renderToStaticMarkup(createElement(MedicationCalendar, { items: [record] }));
  try {
    uiNow = Date.parse("2026-10-27T08:59:59.999-03:00");
    const before = render();
    assert.equal((before.match(/Saldo estimado: 10 comprimidos/g) ?? []).length, 4);
    assert.match(before, />Dose: 1 comprimido</);
    assert.match(before, />Concentração: 25 mg</);
    assert.doesNotMatch(before, /Comprimido ·|por tomada/);
    assert.match(render(projected), />Saldo estimado: 8 comprimidos</);
    uiNow += 1;
    const after = render();
    assert.equal((after.match(/Saldo estimado: 9 comprimidos/g) ?? []).length, 4);
    assert.match(after, /21:00[^"]*Saldo estimado: 9 comprimidos/);
    assert.match(render(projected), />Saldo estimado: 7 comprimidos</);
  } finally {
    uiNow = null;
  }
});

test("agenda preserves distinct forms, association ingredients and doses and identifies reliable manual stock", () => {
  const free = { type: "free", instructions: "Orientação da tomada cadastrada" };
  const tablet = {
    ...item, hasEntries: true, total: 10, stockReferenceAt: "2026-10-27T08:00:00-03:00",
    medication: { ...item.medication, intake: { amount: 0.5, unit: "comprimido" }, posology: free },
  };
  const items = [
    tablet,
    { ...tablet, id: "manual", name: "Solução manual", unit: "ml", total: 0,
      medication: { ...tablet.medication, productForm: "Solução", intake: { amount: 2, unit: "mL" } } },
    { ...tablet, id: "missing", name: "Sem saldo", hasEntries: false, total: 0,
      medication: { ...tablet.medication, productForm: undefined, intake: undefined } },
    { ...tablet, id: "check", name: "Contagem pendente", projectionCheckpoints: [{
      effectiveAt: "2026-10-27T08:30:00-03:00", quantity: null, unit: "unidade",
      stockReferenceAt: tablet.stockReferenceAt, stockReferenceQuantity: 10,
    }], medication: { ...tablet.medication,
      posology: { type: "daily", timesPerDay: 1, times: ["09:00"], notes: "" } } },
  ];
  try {
    uiNow = Date.parse("2026-10-27T09:00:00-03:00");
    const html = renderToStaticMarkup(createElement(MedicationCalendar, { items }));
    assert.match(html, /Solução manual[^"]*Dose: 2 mL[^"]*Solução[^"]*Ingrediente A: 400 mg \+ Ingrediente B: 80 mg[^"]*Saldo: 0 ml/);
    assert.match(html, /Associação[^"]*Dose: 0,5 comprimido[^"]*Saldo: 10 comprimidos/);
    assert.match(html, /Sem saldo[^"]*Saldo não informado/);
    assert.match(html, /Contagem pendente[^"]*Saldo físico a confirmar/);
    assert.doesNotMatch(html, /Saldo estimado:|por tomada/);
  } finally {
    uiNow = null;
  }
});

test("agenda names the stock quantity in tablets only when the stored form and stock unit agree", () => {
  const tablet = {
    ...item, hasEntries: true, total: 1.5, stockReferenceAt: "2026-10-27T08:00:00-03:00",
    medication: { ...item.medication, intake: { amount: 0.5, unit: "comprimido" },
      posology: { type: "daily", timesPerDay: 1, times: ["09:00"], notes: "" } },
  };
  const render = (overrides = {}) =>
    renderToStaticMarkup(createElement(MedicationCalendar, { items: [{ ...tablet, ...overrides }] }));
  try {
    uiNow = Date.parse("2026-10-27T08:59:59-03:00");
    assert.match(render(), />Saldo estimado: 1,5 comprimidos</);
    uiNow += 1000;
    assert.match(render(), />Saldo estimado: 1 comprimido</);
    assert.match(render({ total: 1 }), />Saldo estimado: 0,5 comprimido</);
    assert.match(render({ total: 0.5 }), />Saldo estimado: 0 comprimidos</);
    assert.match(render({ unit: "ml" }), />Saldo de referência: 1,5 ml</);
    assert.match(render({ medication: { ...tablet.medication, productForm: undefined } }), />Saldo estimado: 1 un\.</);
  } finally {
    uiNow = null;
  }
});

test("malformed legacy intakes do not invent a dose or repeat a misleading quantity in web views", () => {
  const fixtures = [1, "comprimido", [1, "comprimido"], {}, { amount: 1 }, { unit: "comprimido" },
    { amount: "1", unit: "comprimido" }, { amount: 1, unit: ["comprimido"] }, { amount: 1, unit: "" }];
  try {
    uiNow = Date.parse("2026-10-27T09:00:00-03:00");
    for (const intake of fixtures) {
      const medication = { ...item.medication, intake,
        posology: { type: "daily", timesPerDay: 1, times: ["09:00"], notes: "" } };
      const props = { item: { ...item, medication }, disabled: false, onClose() {} };
      const calendar = renderToStaticMarkup(createElement(MedicationCalendar, { items: [props.item] }));
      assert.doesNotMatch(calendar, /Dose:|undefined|NaN/);
      assert.match(calendar, />Comprimido</);
      assert.doesNotMatch(renderToStaticMarkup(createElement(MedicationSummary, { medication })), /<dt>Dose<\/dt>/);
      assert.match(renderToStaticMarkup(createElement(MedicationDetailsDialog, props)), /Quantidade por dose não informada/);
      assert.doesNotMatch(renderToStaticMarkup(createElement(ItemForm, { ...props, section: "form" })), /NaN|undefined comprimido/);
    }
  } finally {
    uiNow = null;
  }
});
