import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInThisContext } from "node:vm";
import ts from "typescript";

const require = createRequire(import.meta.url);
const medication = { dosage: { amount: 400, unit: "mg" }, stockPerDose: 1,
  posology: { type: "daily", timesPerDay: 2, times: ["10:00", "21:00"], notes: "" },
  administrationRoute: "oral", customRoute: "", period: { type: "indefinite" } };
const item = { id: "medication", name: "Medicamento", kind: "medicamento", unit: "unidade", medication,
  requiresSpecialControl: false, total: 23, hasEntries: true, lastRestockedAt: null, archivedAt: null,
  stockReferenceAt: "2026-10-26T23:59:00-03:00",
  medicationHistory: [{ effectiveAt: "2026-10-26T23:59:00-03:00", medication, unit: "unidade" }],
  scheduledStockAdjustment: undefined };

function fixture() {
  const modules = new Map();
  const state = [];
  let index = 0;
  const react = { ...require("react"), useEffect() {}, useId: () => "test-field", useRef: (current) => ({ current }), useState(initial) {
    const key = index++;
    if (!(key in state)) state[key] = typeof initial === "function" ? initial() : initial;
    return [state[key], (value) => { state[key] = typeof value === "function" ? value(state[key]) : value; }];
  } };
  function MedicationDetailsDialog() { return null; }
  function ScheduledEntryRefresh() { return null; }
  function load(path) {
    if (modules.has(path)) return modules.get(path);
    const source = readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
    const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
    const result = { exports: {} };
    runInThisContext(`(function(require,module,exports){${compiled}\n})`)((name) => {
      if (name === "react") return react;
      if (name === "next/link") return { default: () => null };
      if (name === "@/app/actions") return { setItemArchivedAction() {} };
      if (name === "@/components/medication-details-dialog") return { MedicationDetailsDialog };
      if (name === "@/components/scheduled-entry-refresh") return { ScheduledEntryRefresh };
      if (name === "@/lib/use-current-time") return { useCurrentTime: () => Date.parse("2026-10-27T12:00:00-03:00") };
      if (name === "@/lib/inventory") return { getInventory: async () => ({ items: [item], configured: true, error: false, nextScheduledEntryAt: "2026-10-28T03:00:00Z" }) };
      if (name.startsWith("@/lib/")) return load(`${name.slice(2)}.ts`);
      if (name.startsWith("@/components/")) return load(`${name.slice(2)}.tsx`);
      return require(name);
    }, result, result.exports);
    modules.set(path, result.exports);
    return result.exports;
  }
  return { load, render(component, props) { index = 0; return component(props); }, MedicationDetailsDialog, ScheduledEntryRefresh };
}
function nodes(node) {
  if (Array.isArray(node)) return node.flatMap(nodes);
  if (!node || typeof node !== "object") return [];
  return [node, ...nodes(node.props?.children)];
}

test("catalog opens the shared dialog with the latest record, including archived medications", () => {
  for (const archivedAt of [null, "2026-10-27T12:00:00Z"]) {
    const f = fixture();
    const { ItemRow } = f.load("components/item-row.tsx");
    const record = { ...item, archivedAt };
    const render = (current) => nodes(f.render(ItemRow, { item: current, disabled: true }));
    render(record).find((node) => node.props?.["aria-label"] === "Ver detalhes de Medicamento").props.onClick();
    const updated = { ...record, medication: { ...medication, productForm: "Comprimido" } };
    const dialog = render(updated).find((node) => node.type === f.MedicationDetailsDialog);
    assert.equal(dialog.props.item, updated);
    assert.equal(dialog.props.disabled, true);
    dialog.props.onClose();
    assert.ok(!render(updated).some((node) => node.type === f.MedicationDetailsDialog));
  }
});

test("Home name and balance open the shared dialog using the current complete inventory record", () => {
  const f = fixture();
  const { HomeMedicationStockList } = f.load("components/home-medication-stock-list.tsx");
  const render = (items = [item], disabled = false) => nodes(f.render(HomeMedicationStockList, { items, disabled }));
  render().find((node) => node.props?.["aria-label"] === "Ver detalhes de Medicamento").props.onClick();
  assert.equal(render().find((node) => node.type === f.MedicationDetailsDialog).props.item, item);
  const updated = { ...item, name: "Atualizado", total: 50 };
  const details = render([updated], true).find((node) => node.type === f.MedicationDetailsDialog);
  assert.equal(details.props.item, updated);
  assert.equal(details.props.disabled, true);
  assert.equal(details.props.canArchive, true);
  details.props.onClose();
  assert.ok(!render().some((node) => node.type === f.MedicationDetailsDialog));
  render().find((node) => node.type?.name === "MedicationStockQuantity").props.onOpen();
  assert.equal(render().find((node) => node.type === f.MedicationDetailsDialog).props.item, item);
  assert.ok(!render([]).some((node) => node.type === f.MedicationDetailsDialog));
});

test("Hoje searches the existing stock rows by brand and ingredient, with no stock requirement", () => {
  const f = fixture();
  const { HomeMedicationStockList } = f.load("components/home-medication-stock-list.tsx");
  const noStock = { ...item, id: "other", name: "Fórmula", total: 0, hasEntries: false,
    medication: { ...medication, otherNames: ["Marca Única"],
      dosage: { components: [{ ingredient: "Ácido", amount: 10, unit: "mg" }] } },
  };
  for (const query of ["  marca unica ", "ACIDO"]) {
    const rows = nodes(f.render(HomeMedicationStockList, { items: [item, noStock], query }));
    assert.ok(rows.some((node) => node.props?.["aria-label"] === "Ver detalhes de Fórmula"));
    assert.ok(!rows.some((node) => node.props?.["aria-label"] === "Ver detalhes de Medicamento"));
  }
});

test("agenda reuses details for timed and untimed doses, preserves the view, and updates the selected record", () => {
  const f = fixture();
  const { MedicationCalendar } = f.load("components/medication-calendar.tsx");
  const free = { ...item, id: "free", name: "Uso livre", medication: { ...medication, posology: { type: "free", instructions: "Se necessário" } } };
  const render = (items = [item, free]) => {
    const content = MedicationCalendar({ items, disabled: true });
    return nodes(f.render(content.type, content.props));
  };
  render().find((node) => node.type === "button" && node.props.children === "Semana").props.onClick();
  render().find((node) => node.type?.name === "CalendarMedicationCard" && node.props.name === item.name).props.onSelect();
  const details = render().find((node) => node.type === f.MedicationDetailsDialog);
  assert.equal(details.props.item, item);
  assert.equal(details.props.disabled, true);
  assert.equal(details.props.doseContext.date, "2026-10-26");
  assert.equal(details.props.doseContext.time, "10:00");
  const updated = { ...item, total: 30, medication: { ...medication, otherNames: ["Nova marca"] } };
  assert.equal(render([updated, free]).find((node) => node.type === f.MedicationDetailsDialog).props.item, updated);
  details.props.onClose();
  assert.ok(!render().some((node) => node.type === f.MedicationDetailsDialog));
  assert.equal(render().find((node) => node.type === "button" && node.props.children === "Semana").props["aria-pressed"], true);
  render().find((node) => node.type?.name === "CalendarMedicationCard" && node.props.name === free.name).props.onSelect();
  const untimed = render().find((node) => node.type === f.MedicationDetailsDialog);
  assert.equal(untimed.props.item, free);
  assert.equal(untimed.props.doseContext.time, null);
  assert.equal(untimed.props.doseContext.reason, "Se necessário");
});

test("agenda passes the stock history and refreshes when scheduled entries activate", async () => {
  const f = fixture();
  const { CalendarSchedule } = f.load("components/calendar-schedule.tsx");
  const data = CalendarSchedule().props.children;
  const content = nodes(await data.type(data.props));
  const calendar = content.find((node) => node.type?.name === "MedicationCalendar");
  assert.equal(calendar.props.items[0], item);
  assert.equal(calendar.props.items[0].medicationHistory, item.medicationHistory);
  assert.equal(content.find((node) => node.type === f.ScheduledEntryRefresh).props.at, "2026-10-28T03:00:00Z");
});

test("turning off an existing association keeps the first concentration and confirms removal of the rest", () => {
  const f = fixture();
  const { MedicationDosageFields } = f.load("components/medication-dosage-fields.tsx");
  const combination = { ...medication, dosage: { components: [
    { ingredient: "Alfa", amount: 10, unit: "mg" },
    { ingredient: "Beta", amount: 2, unit: "mg" },
  ] } };
  const render = () => nodes(f.render(MedicationDosageFields, { medication: combination, tablet: true }));
  render().find((node) => node.props?.name === "association").props.onChange({ target: { checked: false } });
  const fields = render();
  assert.deepEqual(fields.filter((node) => node.props?.name === "dosageAmount").map((node) => node.props.value), ["10"]);
  assert.equal(fields.find((node) => node.props?.name === "confirmRemoval").props.required, true);
});
