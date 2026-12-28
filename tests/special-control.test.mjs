import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInThisContext } from "node:vm";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { getTableColumns } from "drizzle-orm";
import { inventoryDatabase } from "./fixtures/inventory-db.mjs";

const require = createRequire(import.meta.url);

function loadSource(path, overrides, modules = new Map()) {
  if (modules.has(path)) return modules.get(path);
  const source = readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const result = { exports: {} };
  runInThisContext(`(function(require, module, exports) { ${compiled}\n})`)((specifier) => {
    if (specifier in overrides) return overrides[specifier];
    if (specifier === "@/lib/require-access") return { requireAccess: async () => {} };
    if (specifier.startsWith("@/lib/")) return loadSource(`${specifier.slice(2)}.ts`, overrides, modules);
    if (specifier.startsWith("@/components/")) return loadSource(`${specifier.slice(2)}.tsx`, overrides, modules);
    if (["clsx", "tailwind-merge", "class-variance-authority", "@radix-ui/react-slot"].includes(specifier)) return require(specifier);
    assert.ok(["react", "react/jsx-runtime", "lucide-react", "drizzle-orm", "drizzle-orm/pg-core"].includes(specifier), specifier);
    return require(specifier);
  }, result, result.exports);
  modules.set(path, result.exports);
  return result.exports;
}

test("inventory selects and exposes special-control flags without changing stock or medication metadata", async () => {
  const medication = { dosage: { amount: 400, unit: "mg" } };
  const base = {
    unit: "unidade", kind: "medicamento", medication, archived_at: null,
    created_at: "2026-10-01T10:00:00Z",
    stock_entries: [{ quantity: 20, remaining_quantity: 4, created_at: "2026-10-01T10:00:00Z" }],
  };
  const rows = [
    { ...base, id: "required", name: "Controle especial", requires_special_control: true },
    { ...base, id: "not-required", name: "Receita simples", requires_special_control: false },
    { ...base, id: "legacy", name: "Snapshot antigo", requires_prescription: true },
    { ...base, id: "archived", name: "Arquivado", requires_special_control: true, archived_at: "2026-10-02T10:00:00Z" },
  ];
  const before = JSON.stringify(rows);
  let selected;
  const database = inventoryDatabase(rows, [], (table, fields) => {
    selected ??= fields ?? getTableColumns(table);
  });
  const { getInventory } = loadSource("lib/inventory.ts", {
    "next/cache": { cacheLife() {}, cacheTag() {} },
    "next/server": { connection: async () => {} },
    "@/lib/db": { getDb: () => database, isDatabaseConfigured: () => true },
  });
  const inventory = await getInventory();
  assert.equal(inventory.error, false);
  assert.ok(Object.hasOwn(selected, "requires_special_control"));
  assert.deepEqual(inventory.items.map((item) => item.requiresSpecialControl), [true, false, false]);
  assert.equal(inventory.archivedItems[0].requiresSpecialControl, true);
  assert.ok(inventory.items.every((item) => !Object.hasOwn(item, "requiresPrescription")));
  assert.ok(inventory.items.every((item) => item.total === 24 && item.medication === medication));
  assert.equal(JSON.stringify(rows), before);
});

test("sample records explicitly default to no special-control flag", async () => {
  const { getInventory } = loadSource("lib/inventory.ts", {
    "next/cache": { cacheLife() {}, cacheTag() {} },
    "next/server": { connection: async () => {} },
    "@/lib/db": { isDatabaseConfigured: () => false },
  });
  const inventory = await getInventory();
  assert.equal(inventory.configured, false);
  assert.ok([...inventory.items, ...inventory.archivedItems].every((item) => item.requiresSpecialControl === false));
});

test("normal catalog edits leave the separate database special-control flag untouched", async () => {
  const payload = { name: "Aciclovir", unit: "unidade", kind: "medicamento", medication: { dosage: { amount: 400, unit: "mg" } } };
  let updated;
  const { updateItemAction } = loadSource("app/actions.ts", {
    "next/cache": { revalidatePath() {}, updateTag() {} },
    "@/lib/catalog-validation": { parseCatalogForm: () => ({ data: payload }) },
    "@/lib/db": { isDatabaseConfigured: () => true, getDb: () => ({
      insert() { return { values: (data) => { updated = data; return { returning: async () => [{ id: "medication" }] }; } }; },
      transaction(work) { return work(this); },
      select() { return { from() { return this; }, where() { return this; }, for: async () => [] }; },
      update() { return {
        set(data) { updated = data; return this; },
        where() { return this; },
        returning: async () => [{ id: "medication" }],
      }; },
    }) },
  });
  const form = new FormData();
  form.set("itemId", "required");
  const result = await updateItemAction(undefined, form);
  assert.equal(result.status, "success");
  assert.deepEqual(updated, payload);
  assert.equal(Object.hasOwn(updated, "requires_special_control"), false);
});

test("catalog actions save explicit special-control choices and preserve omitted flags", async () => {
  let saved;
  const { createItemAction, updateItemAction } = loadSource("app/actions.ts", {
    "next/cache": { revalidatePath() {}, updateTag() {} },
    "@/lib/db": { isDatabaseConfigured: () => true, getDb: () => ({
      insert() { return { values: (data) => { saved = data; return { returning: async () => [{ id: "medication" }] }; } }; },
      transaction(work) { return work(this); },
      select() { return { from() { return this; }, where() { return this; }, for: async () => [] }; },
      update() { return {
        set(data) { saved = data; return this; },
        where() { return this; },
        returning: async () => [{ id: "medication" }],
      }; },
    }) },
  });
  let savedMedication;
  for (const action of [createItemAction, updateItemAction]) {
    for (const [values, expected] of [[[], undefined], [["false"], false], [["false", "true"], true], [["true"], true]]) {
      const form = new FormData();
      for (const [key, value] of Object.entries({
        itemId: "medication", name: "Lenalidomida", kind: "medicamento", unit: "unidade",
        posologyType: "daily", timesPerDay: "1", doseTimes: "20:00", administrationRoute: "oral",
        periodType: "indefinite", dosageAmount: "25", dosageUnit: "mg", productForm: "Comprimido", intakeAmount: "1",
      })) form.set(key, value);
      if (action === updateItemAction) {
        form.set("section", "posology");
        form.set("previousMedication", JSON.stringify(savedMedication));
        form.set("previousUnit", "unidade");
      }
      for (const value of values) form.append("requiresSpecialControl", value);
      const result = await action(undefined, form);
      assert.equal(result.status, "success");
      assert.equal(saved.requires_special_control, expected);
      assert.equal(Object.hasOwn(saved, "requires_special_control"), expected !== undefined);
      assert.deepEqual(saved.medication.posology.times, ["20:00"]);
      assert.equal(saved.medication.intake.amount, 1);
      savedMedication = saved.medication;

      saved = undefined;
      form.set("requiresSpecialControl", "invalid");
      assert.equal((await action(undefined, form)).status, "error");
      assert.equal(saved, undefined);
    }
  }
});

test("medication create and edit forms expose the current flag and disable it when saving is unavailable", () => {
  const { ItemForm } = loadSource("components/item-form.tsx", {
    "@/app/actions": { createItemAction() {}, updateItemAction() {} },
  });
  const render = (props) => renderToStaticMarkup(createElement(ItemForm, props));
  const checkbox = (html) => html.match(/<input[^>]*type="checkbox"[^>]*name="requiresSpecialControl"[^>]*>/)?.[0];
  const item = { id: "medication", name: "Lenalidomida", unit: "unidade", kind: "medicamento", medication: null, requiresSpecialControl: true };
  const createHtml = render({ kind: "medicamento" });
  assert.ok(checkbox(createHtml));
  assert.doesNotMatch(checkbox(createHtml), /checked/);
  assert.match(createHtml, /type="hidden" name="requiresSpecialControl" value="false"/);
  assert.match(checkbox(render({ item })), /checked/);
  assert.doesNotMatch(checkbox(render({ item: { ...item, requiresSpecialControl: false } })), /checked/);
  assert.match(checkbox(render({ item, disabled: true })), /disabled/);
  assert.equal(checkbox(render({ kind: "item" })), undefined);
});

test("medication create and incomplete edit forms do not assume a tablet", () => {
  const { ItemForm } = loadSource("components/item-form.tsx", {
    "@/app/actions": { createItemAction() {}, updateItemAction() {} },
  });
  const item = { id: "legacy", name: "Medicamento", unit: "unidade", kind: "medicamento", medication: null };
  for (const props of [{ kind: "medicamento" }, { item }]) {
    const html = renderToStaticMarkup(createElement(ItemForm, props));
    assert.doesNotMatch(html, /name="(stockPerDose|intakeAmount|initialStock)"/);
  }
});

test("the shared badge uses readable text and renders nothing for unflagged records", () => {
  const { SpecialControlBadge } = loadSource("components/special-control-badge.tsx", {});
  assert.match(renderToStaticMarkup(createElement(SpecialControlBadge, { required: true })), /Controle especial/);
  assert.doesNotMatch(renderToStaticMarkup(createElement(SpecialControlBadge, { required: true })), /Receita necessária/);
  assert.equal(renderToStaticMarkup(createElement(SpecialControlBadge, { required: false })), "");
});

test("catalog medication rows display the flag independently of their dosage and brand metadata", () => {
  const { ItemRow } = loadSource("components/item-row.tsx", {
    "@/app/actions": { setItemArchivedAction() {} },
    "@/components/item-form": { ItemForm: () => null },
    "react-dom": { useFormStatus: () => ({ pending: false }) },
  });
  const item = { id: "required", name: "Teste", unit: "unidade", kind: "medicamento", medication: null, requiresSpecialControl: true, archivedAt: null, lastRestockedAt: null };
  const render = (overrides) => renderToStaticMarkup(createElement(ItemRow, { item: { ...item, ...overrides } }));
  assert.match(render({}), /Controle especial/);
  assert.doesNotMatch(render({}), />Medicamento<\/span>/);
  assert.doesNotMatch(render({ requiresSpecialControl: false }), /data-slot="badge"/);
  assert.doesNotMatch(render({ requiresSpecialControl: false }), /Controle especial/);
  assert.doesNotMatch(render({ kind: "item" }), /Controle especial/);
});

const scheduledMedication = (overrides = {}) => ({
  id: "controlled", name: "Controlado", kind: "medicamento", unit: "unidade", archivedAt: null,
  requiresSpecialControl: true,
  medication: {
    dosage: { amount: 25, unit: "mg" }, otherNames: ["Marca"],
    posology: { type: "daily", timesPerDay: 2, times: ["08:00", "20:00"], notes: "" },
    administrationRoute: "oral", customRoute: "", period: { type: "indefinite" },
  },
  ...overrides,
});

test("calendar cards show and announce special control on each dose, including untimed cards", () => {
  const { MedicationCalendar } = loadSource("components/medication-calendar.tsx", {
    "next/link": { default: ({ children, ...props }) => createElement("a", props, children) },
    "@/lib/use-current-time": { useCurrentTime: () => Date.parse("2026-10-25T12:00:00-03:00") },
    "@/components/medication-details-dialog": { MedicationDetailsDialog: () => null },
  });
  const items = [
    scheduledMedication(),
    scheduledMedication({ id: "simple", requiresSpecialControl: false }),
    scheduledMedication({ id: "untimed", medication: { ...scheduledMedication().medication, posology: { type: "free", instructions: "Conforme orientação" } } }),
  ];
  const html = renderToStaticMarkup(createElement(MedicationCalendar, { items }));
  assert.equal((html.match(/data-badge="special-control"/g) ?? []).length, 3);
  assert.equal((html.match(/aria-label="[^"]*Controle especial\. Ver detalhes"/g) ?? []).length, 3);
});

test("calendar route badges use registered labels on every dose and custom untimed routes without inventing missing routes", () => {
  const { MedicationCalendar } = loadSource("components/medication-calendar.tsx", {
    "next/link": { default: ({ children, ...props }) => createElement("a", props, children) },
    "@/lib/use-current-time": { useCurrentTime: () => Date.parse("2026-10-25T12:00:00-03:00") },
    "@/components/medication-details-dialog": { MedicationDetailsDialog: () => null },
  });
  const { ADMINISTRATION_ROUTES } = loadSource("lib/medications.ts", {});
  const routes = ADMINISTRATION_ROUTES.filter((route) => route.value !== "outra");
  const items = routes.map((route) => scheduledMedication({
    id: route.value, name: route.value, requiresSpecialControl: false,
    medication: { ...scheduledMedication().medication, administrationRoute: route.value },
  }));
  items.push(scheduledMedication({
    id: "custom", name: "Personalizado",
    medication: { ...scheduledMedication().medication, administrationRoute: "outra", customRoute: "Via personalizada",
      posology: { type: "free", instructions: "Conforme orientação" } },
  }));
  const before = JSON.stringify(items);
  const render = (values) => renderToStaticMarkup(createElement(MedicationCalendar, { items: values }));
  const html = render(items);
  assert.equal((html.match(/data-badge="route"/g) ?? []).length, routes.length * 2 + 1);
  for (const route of routes) {
    assert.equal(html.split(`data-badge="route">${route.label}</span>`).length - 1, 2);
    assert.ok(html.includes(`Via: ${route.label}`));
  }
  assert.match(html, /data-badge="route">Via personalizada<\/span>/);
  assert.match(html, /aria-label="Horário não definido, Personalizado,[^"]*Via: Via personalizada, Controle especial/);
  assert.equal(JSON.stringify(items), before);
  for (const medication of [null, { ...scheduledMedication().medication, administrationRoute: "", customRoute: "" }]) {
    const incomplete = render([scheduledMedication({ medication, requiresSpecialControl: false })]);
    assert.doesNotMatch(incomplete, /data-badge="route"|data-slot="event-badges"|Via:/);
  }
});

test("the A4 print sheet renders the same badge at every registered dose only for flagged medications", () => {
  const { MedicationPrintSheet } = loadSource("components/medication-print-sheet.tsx", {});
  const items = [scheduledMedication(), scheduledMedication({ id: "simple", name: "Receita simples", requiresSpecialControl: false })];
  const html = renderToStaticMarkup(createElement(MedicationPrintSheet, { items, generatedAt: "2026-10-25T12:00:00-03:00" }));
  assert.equal((html.match(/data-badge="special-control"/g) ?? []).length, 2);
  assert.equal((html.match(/>Controle especial<\/span>/g) ?? []).length, 2);
  assert.doesNotMatch(html, /Receita necessária/);
});
