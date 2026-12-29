import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInThisContext } from "node:vm";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { getTableName } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { inventoryDatabase } from "./fixtures/inventory-db.mjs";

const require = createRequire(import.meta.url);
function sourceLoader(overrides = {}, globals = {}) {
  const modules = new Map();
  return function load(path) {
    if (modules.has(path)) return modules.get(path);
    const source = readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
    const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
    const result = { exports: {} };
    runInThisContext(`(function(require, module, exports, Date, document, setTimeout, clearTimeout, window, setInterval, clearInterval) { ${compiled}\n})`)((specifier) => {
      if (specifier in overrides) return overrides[specifier];
    if (specifier === "@/lib/require-access") return { requireAccess: async () => {} };
      if (specifier.startsWith("@/")) return load(`${specifier.slice(2)}.${specifier.startsWith("@/components/") ? "tsx" : "ts"}`);
      assert.ok(["react", "react/jsx-runtime", "lucide-react", "drizzle-orm", "drizzle-orm/pg-core", "clsx", "tailwind-merge", "class-variance-authority", "@radix-ui/react-slot"].includes(specifier), specifier);
      return require(specifier);
    }, result, result.exports, globals.Date ?? Date, globals.document, globals.setTimeout ?? setTimeout, globals.clearTimeout ?? clearTimeout, globals.window, globals.setInterval ?? setInterval, globals.clearInterval ?? clearInterval);
    modules.set(path, result.exports);
    return result.exports;
  };
}

const load = sourceLoader();
const { formatEntryDateTime, parseEntryDateTime, entryTimestampForUpdate } = load("lib/entry-dates.ts");
const { summarizeStockEntries: summarize } = load("lib/inventory-stock.ts");
const { getMedicationStockEstimate, projectMedicationRestock } = load("lib/medication-stock.ts");
const forecast = (item, now) => {
  const estimate = getMedicationStockEstimate(item, now);
  return estimate.status === "estimated" ? projectMedicationRestock(item, estimate.remaining, now) : estimate;
};
const { EntryDateField } = load("components/entry-date-field.tsx");
const { formatDate } = load("lib/units.ts");
const now = new Date("2026-10-06T12:00:00-03:00");
const entry = (date, quantity = 30, remaining = 0) => ({ created_at: `${date}-03:00`, quantity, remaining_quantity: remaining });

test("past and future local dates round-trip in Recife, including midnight and leap days", () => {
  for (const local of ["2020-01-01T00:00", "2026-10-06T12:00", "2026-10-07T23:59", "2028-02-29T08:15"]) {
    const timestamp = parseEntryDateTime(local);
    assert.equal(timestamp, new Date(`${local}:00-03:00`).toISOString());
    assert.equal(formatEntryDateTime(timestamp), local);
  }
  assert.equal(formatEntryDateTime("2026-10-07T01:00:00Z"), "2026-10-06T22:00");
});

test("missing, malformed, impossible and timezone-bearing input is rejected", () => {
  for (const value of [null, undefined, "", "2026-02-29T08:00", "2026-04-31T08:00", "2026-13-01T08:00", "2026-10-00T08:00", "0000-01-01T00:00", "2026-10-06T24:00", "2026-10-06T12:60", "2026-10-06T8:00", "2026-10-06T08:00Z", "2026-10-06T08:00:00", "2026-10-06", "tomorrow", new File(["date"], "date.txt")]) {
    assert.equal(parseEntryDateTime(value), null, String(value));
  }
});

test("editing quantities preserves the original exact timestamp unless the date changes", () => {
  const previous = "2026-10-06T15:24:39.123456+00:00";
  assert.equal(entryTimestampForUpdate("2026-10-06T12:24", previous), previous);
  assert.equal(entryTimestampForUpdate("2026-10-07T12:24", previous), "2026-10-07T15:24:00.000Z");
  assert.equal(entryTimestampForUpdate("2026-02-29T12:24", previous), null);
});

test("date fields are required, accessible and allow past and future dates", () => {
  const html = renderToStaticMarkup(createElement(EntryDateField, { id: "test-date", defaultValue: "2026-10-06T12:00" }));
  assert.match(html, /type="datetime-local"/);
  assert.match(html, /name="entryDate"/);
  assert.match(html, /value="2026-10-06T12:00"/);
  assert.match(html, /required=""/);
  assert.match(html, /aria-describedby="test-date-hint"/);
  assert.match(html, /Horário de Recife/);
  assert.doesNotMatch(html, /\smin=/);
  assert.match(formatDate("2030-01-01T12:00:00Z"), /2030/);
  assert.match(formatDate("2030-01-01T12:00:00Z"), /09:00/);
});

test("new and restored Entrada forms expose the date field without missing-feedback crashes", () => {
  const fixture = { id: "item", name: "Teste", unit: "ml", kind: "item", medication: null };
  const loader = sourceLoader({
    react: { ...require("react"), useId: () => "test-entry", useState: (value) => [typeof value === "function" ? value() : value, () => {}], useActionState: () => [undefined, () => {}, false] },
    "@/app/actions": { createEntryAction() {}, updateEntryAction() {}, deleteEntryAction() {} },
    "@/components/searchable-item-select": { SearchableItemSelect: () => null },
  });
  const html = renderToStaticMarkup(createElement(loader("components/entry-form.tsx").EntryForm, { items: [fixture], kind: "item" }));
  assert.match(html, /name="entryDate"/);
  assert.match(html, /Confirmar entrada/);
});

test("scheduled history entries show their status and existing date in the editor", () => {
  const fixture = { id: "item", name: "Teste", unit: "ml", kind: "item", medication: null };
  const loader = sourceLoader({
    react: { ...require("react"), useState: (value) => [value === false ? true : value, () => {}], useActionState: () => [undefined, () => {}, false] },
    "react-dom": { useFormStatus: () => ({ pending: false }) },
    "@/app/actions": { updateEntryAction() {}, deleteEntryAction() {} },
    "@/components/searchable-item-select": { SearchableItemSelect: () => null },
  });
  const history = { id: "entry", itemId: "item", itemName: "Teste", unit: "ml", kind: "item", quantity: 20, remainingQuantity: 2, createdAt: "2030-01-01T12:00:00Z", scheduled: true };
  const html = renderToStaticMarkup(createElement(loader("components/entry-history.tsx").EntryHistory, { items: [fixture], entries: [history] }));
  assert.match(html, /Agendada/);
  assert.match(html, /2030/);
  assert.match(html, /value="2030-01-01T09:00"/);
  assert.match(html, /Salvar alteração/);
});

test("backdated entries are ordered by their chosen date and leave newer stock unchanged", () => {
  const entries = [entry("2026-10-05T12:00:00", 20, 2), entry("2026-10-01T12:00:00", 30, 5)];
  const before = JSON.stringify(entries);
  assert.deepEqual(summarize(entries, now), { total: 22, averagePerDay: 8.25, hasEntries: true, lastRestockedAt: entries[0].created_at, stockReferenceAt: entries[0].created_at, nextEntryAt: null });
  assert.equal(JSON.stringify(entries), before);
});

test("future entries do not replace today's stock, average or last restock", () => {
  const existing = [entry("2026-10-01T12:00:00", 30, 5), entry("2026-10-05T12:00:00", 20, 2)];
  const future = entry("2026-10-06T12:01:00", 90, 10);
  const result = summarize([future, ...existing], now);
  assert.deepEqual(result, { ...summarize(existing, now), nextEntryAt: future.created_at });
  const activated = summarize([future, ...existing], new Date(future.created_at));
  assert.equal(activated.total, 100);
  assert.equal(activated.lastRestockedAt, future.created_at);
  assert.equal(activated.nextEntryAt, null);
});

test("only scheduled entries means no current stock, and legacy additive stock ignores future purchases", () => {
  const future = entry("2026-10-07T12:00:00", 100, null);
  assert.deepEqual(summarize([future], now), { total: 0, averagePerDay: null, hasEntries: false, lastRestockedAt: null, stockReferenceAt: null, nextEntryAt: future.created_at });
  assert.equal(summarize([future, entry("2026-10-01T12:00:00", 30, null), entry("2026-10-05T12:00:00", 20, null)], now).total, 50);
});

test("a future medication purchase does not clear today's five-day warning", () => {
  const medication = { posology: { type: "daily", timesPerDay: 2, times: ["08:00", "20:00"], notes: "" }, period: { type: "indefinite" }, dosage: { amount: 500, unit: "mg" }, intake: { amount: 1, unit: "comprimido", stockMode: "tablet" } };
  const existing = entry("2026-10-01T07:00:00", 20, 0);
  const future = entry("2026-10-07T07:00:00", 60, 0);
  const result = forecast({ kind: "medicamento", unit: "unidade", medication, medicationHistory: [{ effectiveAt: existing.created_at, medication, unit: "unidade" }], ...summarize([existing, future], now) }, now);
  assert.equal(result.daysLeft, 4);
  assert.equal(result.lastCoveredDate, "2026-10-10");
  assert.equal(result.urgent, true);
  assert.equal(result.buyDate, "2026-10-11");
  assert.equal(forecast({ kind: "medicamento", unit: "unidade", medication, total: 20, hasEntries: true, lastRestockedAt: "2026-10-06T12:01:00-03:00" }, now).status, "unavailable");
});

function actionsFixture(options = {}) {
  const writes = [];
  const invalidations = [];
  const transactions = [];
  const item = { name: "Teste", unit: "ml", kind: "item", archived_at: null, ...options.item };
  const previous = options.previous ?? { created_at: "2026-10-06T15:00:39.123456Z", entry_type: "purchase" };
  const database = {
    async transaction(work) {
      transactions.push(writes.length);
      const start = writes.length;
      try {
        return await work(this);
      } catch (error) {
        writes.splice(start);
        throw error;
      }
    },
    select() {
      let table;
      return {
        from(value) { table = getTableName(value); return this; },
        where() { return this; },
        limit() { return this; },
        for() { return this; },
        then(resolve, reject) {
          const rows = table === "items" ? (options.missingItem ? [] : [item]) : options.missing ? [] : [previous];
          return Promise.resolve(rows).then(resolve, reject);
        },
      };
    },
    insert(table) {
      return {
        values(data) {
          if (options.failInsert) throw new Error("synthetic insert failure");
          writes.push({ type: "insert", table: getTableName(table), data });
          return { returning: async () => [{ id: "entry" }] };
        },
      };
    },
    update(table) {
      return {
        set(data) {
          if (options.updated !== false) writes.push({ type: "update", table: getTableName(table), data });
          return this;
        },
        where() { return this; },
        returning: async () => options.updated === false ? [] : [{ id: "entry" }],
      };
    },
  };
  const actions = sourceLoader({
    "next/cache": { revalidatePath: (path) => invalidations.push(path), updateTag: (tag) => invalidations.push(tag) },
    "@/lib/db": { getDb: () => database, isDatabaseConfigured: () => true },
  })("app/actions.ts");
  const form = (overrides = {}) => {
    const data = new FormData();
    for (const [key, value] of Object.entries({ entryId: "entry", itemId: "item", kind: "item", quantity: "12.5", remainingQuantity: "3", entryDate: "2026-10-06T12:00", ...overrides })) data.set(key, value);
    return data;
  };
  return { actions, writes, invalidations, transactions, form };
}

test("creation actions save explicit past and future timestamps with quantities unchanged", async () => {
  for (const entryDate of ["2026-10-01T00:00", "2027-01-01T23:59"]) {
    const { actions, writes, invalidations, form } = actionsFixture();
    assert.equal((await actions.createEntryAction({}, form({ entryDate }))).status, "success");
    assert.deepEqual(writes, [{ type: "insert", table: "stock_entries", data: { item_id: "item", entry_type: "purchase", quantity: 12.5, remaining_quantity: 3, created_at: parseEntryDateTime(entryDate) } }]);
    assert.ok(invalidations.includes("inventory"));
  }
});

test("update actions save changed dates and preserve precise unchanged dates", async () => {
  for (const entryDate of ["2026-10-06T12:00", "2027-01-01T09:00", "2026-09-01T09:00"]) {
    const { actions, writes, form } = actionsFixture();
    assert.equal((await actions.updateEntryAction({}, form({ entryDate }))).status, "success");
    assert.equal(writes[0].data.created_at, entryDate === "2026-10-06T12:00" ? "2026-10-06T15:00:39.123456Z" : parseEntryDateTime(entryDate));
    assert.equal(writes[0].data.quantity, 12.5);
    assert.equal(writes[0].data.remaining_quantity, 3);
  }
});

test("invalid dates never reach the database through either action", async () => {
  const { actions, writes, form } = actionsFixture();
  for (const action of [actions.createEntryAction, actions.updateEntryAction]) {
    for (const entryDate of ["", "2026-02-29T08:00", "2026-10-06T24:00"]) {
      const result = await action({}, form({ entryDate }));
      assert.equal(result.status, "error");
      assert.match(result.message, /data e hora válidas/);
    }
  }
  assert.equal(writes.length, 0);
});

test("missing entries and failed updates do not report success", async () => {
  for (const options of [{ missing: true }, { updated: false }]) {
    const { actions, writes, form } = actionsFixture(options);
    assert.equal((await actions.updateEntryAction({}, form())).status, "error");
    if (options.missing) assert.equal(writes.length, 0);
  }
});

test("scheduled medication entries retain whole-unit and selected-kind validation", async () => {
  const { actions, writes, form } = actionsFixture({ item: { kind: "medicamento", unit: "unidade" } });
  assert.equal((await actions.createEntryAction({}, form({ kind: "medicamento", entryDate: "2027-01-01T08:00" }))).status, "error");
  assert.equal((await actions.createEntryAction({}, form({ quantity: "30", entryDate: "2027-01-01T08:00" }))).status, "error");
  assert.equal(writes.length, 0);
  assert.equal((await actions.createEntryAction({}, form({ kind: "medicamento", quantity: "30", entryDate: "2027-01-01T08:00" }))).status, "success");
  assert.equal(writes[0].data.quantity, 30);
});

test("scheduled refresh activates once, rechecks background tabs and cleans up", () => {
  let clock = Date.parse("2026-10-06T15:00:00Z");
  const timestamp = "2026-10-06T15:01:00Z";
  let refreshes = 0;
  let timeout;
  let visibility;
  let cleaned = false;
  const loader = sourceLoader({
    react: { useEffect: (effect) => { cleanup = effect(); } },
    "next/navigation": { useRouter: () => ({ refresh: () => { refreshes += 1; } }) },
  }, {
    Date: class extends Date { static now() { return clock; } },
    document: { addEventListener: (event, callback) => { assert.equal(event, "visibilitychange"); visibility = callback; }, removeEventListener: (event, callback) => { assert.equal(callback, visibility); cleaned = true; } },
    setTimeout: (callback, delay) => { timeout = { callback, delay }; return 1; },
    clearTimeout: () => {},
  });
  let cleanup;
  loader("components/scheduled-entry-refresh.tsx").ScheduledEntryRefresh({ at: timestamp });
  assert.equal(timeout.delay, 60_000);
  assert.equal(refreshes, 0);
  clock = Date.parse(timestamp);
  visibility();
  timeout.callback();
  assert.equal(refreshes, 1);
  cleanup();
  assert.equal(cleaned, true);
});

test("inventory requests re-evaluate the same database snapshot when a scheduled entry becomes due", async () => {
  let clock = Date.parse("2026-10-06T15:00:00Z");
  let connections = 0;
  const existing = entry("2026-10-01T07:00:00", 30, 2);
  const future = entry("2026-10-06T12:01:00", 60, 1);
  const rows = {
    items: [{ id: "item", name: "Teste", unit: "unidade", kind: "item", medication: null, archived_at: null, created_at: "2026-10-01T10:00:00Z", stock_entries: [existing, future] }],
    stock_entries: [{ id: "future", item_id: "item", ...future, items: { name: "Teste", unit: "unidade", kind: "item" } }],
  };
  const database = inventoryDatabase(rows.items, rows.stock_entries);
  const { getInventory } = sourceLoader({
    "next/cache": { cacheLife() {}, cacheTag() {} },
    "next/server": { connection: async () => { connections += 1; } },
    "@/lib/db": { getDb: () => database, isDatabaseConfigured: () => true },
  }, { Date: class extends Date { constructor(value) { super(value ?? clock); } } })("lib/inventory.ts");
  const before = JSON.stringify(rows);
  const scheduled = await getInventory();
  assert.equal(scheduled.error, false);
  assert.equal(scheduled.items[0].total, 32);
  assert.equal(scheduled.recentEntries[0].scheduled, true);
  assert.equal(scheduled.nextScheduledEntryAt, future.created_at);
  clock = new Date(future.created_at).getTime();
  const activated = await getInventory();
  assert.equal(activated.items[0].total, 61);
  assert.equal(activated.recentEntries[0].scheduled, false);
  assert.equal(activated.nextScheduledEntryAt, null);
  assert.equal(connections, 2);
  assert.equal(JSON.stringify(rows), before);
});

const adjustment = (date, balance) => ({ ...entry(date, 0, balance), entry_type: "adjustment" });

test("adjustments replace the balance, preserve purchase dates and never count corrections as consumption", () => {
  const purchase = entry("2026-10-01T12:00:00", 30, 5);
  for (const balance of [0, 4, 80, 12.5]) {
    const corrected = adjustment("2026-10-05T23:59:00", balance);
    const movements = [corrected, purchase];
    const before = JSON.stringify(movements);
    const result = summarize(movements, now);
    assert.equal(result.total, balance);
    assert.equal(result.lastRestockedAt, purchase.created_at);
    assert.equal(result.stockReferenceAt, corrected.created_at);
    assert.equal(result.averagePerDay, null);
    assert.equal(result.hasEntries, true);
    assert.equal(JSON.stringify(movements), before);
    const alone = summarize([corrected], now);
    assert.equal(alone.total, balance);
    assert.equal(alone.lastRestockedAt, null);
  }
});

test("future adjustments activate at their exact time; edits/deletion and older adjustments use chronological history", () => {
  const purchase = entry("2026-10-01T12:00:00", 30, 5);
  const older = adjustment("2026-09-30T23:59:00", 300);
  const future = adjustment("2026-10-06T23:59:00", 7);
  const before = summarize([future, purchase, older], now);
  assert.equal(before.total, 35);
  assert.equal(before.nextEntryAt, future.created_at);
  const after = summarize([future, purchase, older], new Date(future.created_at));
  assert.equal(after.total, 7);
  assert.equal(after.stockReferenceAt, future.created_at);
  assert.equal(after.lastRestockedAt, purchase.created_at);
  assert.equal(summarize([purchase, older], now).total, 35);
  assert.equal(summarize([adjustment("2026-10-05T23:59:00", 9), purchase], now).total, 9);
  assert.deepEqual(summarize([future], now).scheduledStockAdjustment, { quantity: 7, effectiveAt: future.created_at });
  assert.equal(after.scheduledStockAdjustment, undefined);
  assert.equal(before.scheduledStockAdjustment, undefined);
  assert.equal(summarize([entry("2026-10-06T22:00:00", 10, 2), future], now).scheduledStockAdjustment, undefined);
});

test("purchases after adjustments start a new baseline and legacy additive purchases cannot resurrect earlier stock", () => {
  const purchase = entry("2026-10-01T12:00:00", 30, 5);
  const corrected = adjustment("2026-10-02T23:59:00", 7);
  const bought = entry("2026-10-05T12:00:00", 10, 2);
  assert.equal(summarize([bought, corrected, purchase], now).total, 12);
  assert.equal(summarize([bought, corrected, purchase], now).averagePerDay, null);
  const additive = { ...bought, remaining_quantity: null };
  assert.equal(summarize([additive, corrected, purchase], now).total, 17);
});

test("medication forecasts use end-of-day adjustment time, not purchase time or earlier doses", () => {
  const corrected = adjustment("2026-10-26T23:59:00", 2);
  const medication = { posology: { type: "daily", timesPerDay: 2, times: ["10:00", "21:00"], notes: "" }, period: { type: "indefinite" }, dosage: { amount: 400, unit: "mg" }, intake: { amount: 1, unit: "comprimido", stockMode: "tablet" } };
  const referenceNow = new Date("2026-10-27T00:00:00-03:00");
  const item = { kind: "medicamento", unit: "unidade", medication, medicationHistory: [{ effectiveAt: corrected.created_at, medication, unit: "unidade" }], ...summarize([corrected], referenceNow) };
  assert.equal(item.lastRestockedAt, null);
  assert.equal(forecast(item, referenceNow).buyDate, "2026-10-28");
  assert.equal(forecast(item, referenceNow).buyTime, "10:00");
  assert.equal(forecast({ ...item, total: 0 }, referenceNow).buyDate, "2026-10-27");
});

test("adjustment actions accept zero and dated balances, reject invalid values, and cannot convert purchases", async () => {
  for (const balance of ["0", "7", "12.5"]) {
    const { actions, writes, form } = actionsFixture();
    assert.equal((await actions.createEntryAction({}, form({ entryType: "adjustment", quantity: "0", remainingQuantity: balance, entryDate: "2026-10-26T23:59" }))).status, "success");
    assert.equal(writes[0].data.entry_type, "adjustment");
    assert.equal(writes[0].data.quantity, 0);
    assert.equal(writes[0].data.remaining_quantity, Number(balance));
    assert.equal(writes[0].data.created_at, "2026-10-27T02:59:00.000Z");
  }
  for (const values of [{ remainingQuantity: "" }, { remainingQuantity: "-1" }, { remainingQuantity: "Infinity" }, { quantity: "2" }, { entryType: "invalid" }, { entryDate: "2026-02-29T23:59" }]) {
    const { actions, writes, form } = actionsFixture();
    assert.equal((await actions.createEntryAction({}, form({ entryType: "adjustment", quantity: "0", remainingQuantity: "7", ...values }))).status, "error");
    assert.equal(writes.length, 0);
  }
  const fixture = actionsFixture({ item: { unit: "unidade" } });
  assert.equal((await fixture.actions.createEntryAction({}, fixture.form({ entryType: "adjustment", quantity: "0", remainingQuantity: "1.5" }))).status, "error");
  assert.equal(fixture.writes.length, 0);
  const editing = actionsFixture({ previous: { entry_type: "adjustment", created_at: "2026-10-06T15:00:39.123456Z" } });
  assert.equal((await editing.actions.updateEntryAction({}, editing.form({ entryType: "adjustment", quantity: "0", remainingQuantity: "0" }))).status, "success");
  assert.equal(editing.writes[0].data.created_at, "2026-10-06T15:00:39.123456Z");
  assert.equal(editing.writes[0].data.remaining_quantity, 0);
  assert.equal((await editing.actions.updateEntryAction({}, editing.form())).status, "error");
  const purchase = actionsFixture();
  assert.equal((await purchase.actions.updateEntryAction({}, purchase.form({ entryType: "adjustment", quantity: "0" }))).status, "error");
  assert.equal(purchase.writes.length, 0);
});

test("adjustment UI labels balances and dates without purchased quantities, including scheduled history editors", () => {
  const fixture = { id: "item", name: "Teste", unit: "unidade", kind: "item", medication: null };
  const loader = sourceLoader({
    react: { ...require("react"), useState: (value) => [value === false ? true : typeof value === "function" ? value() : value, () => {}], useActionState: () => [undefined, () => {}, false] },
    "react-dom": { useFormStatus: () => ({ pending: false }) },
    "@/app/actions": { createEntryAction() {}, updateEntryAction() {}, deleteEntryAction() {} },
    "@/components/searchable-item-select": { SearchableItemSelect: () => null },
  });
  const html = renderToStaticMarkup(createElement(loader("components/entry-form.tsx").EntryForm, { items: [fixture], kind: "item", entryType: "adjustment" }));
  assert.match(html, /Saldo total em estoque/);
  assert.match(html, /Data e hora de referência do saldo/);
  assert.match(html, /Confirmar ajuste/);
  assert.doesNotMatch(html, /Quanto foi comprado/);
  const history = { id: "entry", itemId: "item", itemName: "Teste", unit: "unidade", kind: "item", entryType: "adjustment", quantity: 0, remainingQuantity: 7, createdAt: "2030-01-01T12:00:00Z", scheduled: true };
  const historyHtml = renderToStaticMarkup(createElement(loader("components/entry-history.tsx").EntryHistory, { items: [fixture], entries: [history] }));
  assert.match(historyHtml, /Ajuste de estoque/);
  assert.match(historyHtml, /Agendado/);
  assert.match(historyHtml, /Saldo: 7/);
  assert.doesNotMatch(historyHtml, /Restavam|Comprado|\+0/);
  assert.match(historyHtml, /Saldo total em estoque/);
});

test("a tablet opening balance in the creation minute does not predate its first schedule", async () => {
  const firstSchedule = "2026-10-06T15:00:39.123456Z";
  const createdAt = "2026-10-06T15:00:39.000000Z";
  const tablet = { kind: "medicamento", unit: "unidade", createdAt, firstSchedule,
    medication: { productForm: "Comprimido", intake: { amount: 0.5, unit: "comprimido", stockMode: "tablet" } } };
  for (const [item, minute, align] of [
    [tablet, "12:00", true], [tablet, "11:59", false], [tablet, "12:01", false],
    [{ ...tablet, createdAt: "2026-10-01T09:00:00Z" }, "12:00", false],
    [{ ...tablet, medication: { productForm: "Creme" } }, "12:00", false],
    [{ ...tablet, medication: null, kind: "item" }, "12:00", false],
  ]) {
    const { actions, writes, form } = actionsFixture({ item });
    const entryDate = "2026-10-06T" + minute;
    const result = await actions.createEntryAction({}, form({ entryDate, kind: item.kind, quantity: "0",
      remainingQuantity: "6", entryType: "adjustment" }));
    assert.equal(result.status, "success");
    assert.equal(writes[0].data.created_at, align ? firstSchedule : parseEntryDateTime(entryDate));
    assert.equal(writes[0].data.remaining_quantity, 6);
  }
});

const posologyMedication = {
  productForm: "Comprimido", intake: { unit: "comprimido", amount: 0.5 },
  administrationRoute: "oral", customRoute: "", period: { type: "indefinite" },
  posology: { type: "daily", timesPerDay: 1, times: ["00:00"], notes: "" },
};
function posologyForm(balance, overrides = {}) {
  const result = new FormData();
  for (const [key, value] of Object.entries({
    itemId: "tablet", kind: "medicamento", name: "Comprimido sintético", unit: "unidade",
    previousUnit: "unidade", previousMedication: JSON.stringify(posologyMedication),
    productForm: "Comprimido", section: "posology", intakeAmount: "0.5", posologyType: "daily",
    timesPerDay: "1", doseTimes: "00:00", administrationRoute: "oral", periodType: "indefinite",
    ...overrides,
  })) result.set(key, value);
  if (balance !== undefined) result.set("stockAdjustment", balance);
  return result;
}

test("posology edits save without creating a physical adjustment and reject stale edits", async () => {
  for (const updated of [true, false]) {
    const { actions, writes, invalidations, transactions } = actionsFixture({ updated });
    const result = await actions.updateItemAction({}, posologyForm(undefined, { doseTimes: "20:00" }));
    assert.equal(result.status, updated ? "success" : "error");
    assert.deepEqual(writes.map(({ table }) => table), updated ? ["items"] : []);
    if (updated) assert.deepEqual(writes[0].data.medication.posology.times, ["20:00"]);
    assert.equal(transactions.length, 1);
    assert.deepEqual(invalidations, updated ? ["inventory", "/", "/itens", "/medicamentos/imprimir", "/agenda", "/entradas"] : []);
  }
});

test("a nonempty count sent to the former posology input is redirected to Saldo without writing", async () => {
  const { actions, writes, invalidations } = actionsFixture();
  const result = await actions.updateItemAction({}, posologyForm("7"));
  assert.equal(result.status, "error");
  assert.match(result.message, /Saldo/);
  assert.deepEqual(writes, []);
  assert.deepEqual(invalidations, []);
});

test("a physical count writes only an absolute adjustment at the database clock", async () => {
  const tablet = { kind: "medicamento", unit: "unidade", medication: posologyMedication };
  for (const [item, input, expected] of [[tablet, "0", 0], [tablet, "12,375", 12.375],
    [{ kind: "item", unit: "ml" }, "0.125", 0.125], [{ kind: "item", unit: "unidade" }, "8", 8]]) {
    const { actions, writes, invalidations, transactions, form } = actionsFixture({ item });
    const result = await actions.updateStockBalanceAction({}, form({ unit: item.unit, balance: input }));
    assert.equal(result.status, "success");
    assert.equal(transactions.length, 1);
    assert.equal(writes.length, 1);
    const { created_at, ...data } = writes[0].data;
    assert.equal(new PgDialect().sqlToQuery(created_at).sql, "clock_timestamp()");
    assert.deepEqual({ ...writes[0], data }, { type: "insert", table: "stock_entries",
      data: { item_id: "item", entry_type: "adjustment", quantity: 0, remaining_quantity: expected } });
    assert.deepEqual(invalidations, ["inventory", "/", "/itens", "/medicamentos/imprimir", "/agenda", "/entradas"]);
  }
});

test("invalid, archived, stale or failed counts leave inventory and cache untouched", async () => {
  const cases = [
    ...["", "-1", "Infinity", "abc", "0.0001", "1000000000", "0x10", new File(["2"], "saldo.txt")]
      .map((balance) => [{}, { unit: "ml", balance }]),
    [{ item: { unit: "gotas", kind: "medicamento", medication: { productForm: "Gotas" } } }, { unit: "gotas", balance: "0.5" }],
    [{ item: { unit: "unidade", kind: "medicamento", medication: {} } }, { unit: "unidade", balance: "0.5" }],
    [{ item: { unit: "unidade" } }, { unit: "unidade", balance: "0.5" }],
    [{ item: { archived_at: now.toISOString() } }, { unit: "ml", balance: "2" }],
    [{ missingItem: true }, { unit: "ml", balance: "2" }],
    [{}, { unit: "unidade", balance: "2" }],
    [{ failInsert: true }, { unit: "ml", balance: "2" }],
  ];
  for (const [options, input] of cases) {
    const { actions, writes, invalidations, form } = actionsFixture(options);
    assert.equal((await actions.updateStockBalanceAction({}, form(input))).status, "error");
    assert.deepEqual(writes, []);
    assert.deepEqual(invalidations, []);
  }
});

test("a fractional tablet adjustment remains editable without truncating its reference time", async () => {
  const created_at = "2026-10-06T15:00:39.123456Z";
  const { actions, writes, form } = actionsFixture({
    item: { kind: "medicamento", unit: "unidade", medication: posologyMedication },
    previous: { entry_type: "adjustment", created_at },
  });
  const data = form({ entryType: "adjustment", kind: "medicamento", quantity: "0", remainingQuantity: "1,375" });
  assert.equal((await actions.updateEntryAction({}, data)).status, "success");
  assert.equal(writes[0].data.remaining_quantity, 1.375);
  assert.equal(writes[0].data.created_at, created_at);
});

test("a count is only effective once its exact database timestamp is reached", () => {
  const early = { ...adjustment("2026-10-06T12:00:00", 4), created_at: "2026-10-06T15:00:00.000001Z" };
  const late = { ...early, remaining_quantity: 2, created_at: "2026-10-06T15:00:00.000002Z" };
  const atMinute = new Date("2026-10-06T15:00:00Z");
  const before = summarize([late, early], atMinute);
  assert.equal(before.hasEntries, false);
  assert.equal(before.nextEntryAt, early.created_at);
  assert.equal(summarize([late, early], new Date(atMinute.getTime() + 1)).total, 2);
});

test("medication-only inventory preserves history when newer general entries fill the shared limit", async () => {
  const base = { unit: "unidade", medication: null, archived_at: null, created_at: now.toISOString() };
  const other = { ...base, id: "other", name: "Item geral", kind: "item" };
  const medication = { ...base, id: "medication", name: "Medicamento ativo", kind: "medicamento" };
  const archived = { ...medication, id: "archived", name: "Medicamento arquivado", archived_at: now.toISOString() };
  const movement = (id, item) => ({
    id, item_id: item.id, items: item, quantity: 1, remaining_quantity: 0, created_at: now.toISOString(),
  });
  const rows = Array.from({ length: 21 }, (_, index) => movement(`other-${index}`, other));
  rows.push(movement("archived-movement", archived), movement("active-movement", medication));
  const db = inventoryDatabase([other, medication, archived], rows);
  const { getInventory } = sourceLoader({
    "next/cache": { cacheLife() {}, cacheTag() {} },
    "next/server": { connection: async () => {} },
    "@/lib/db": { getDb: () => db, isDatabaseConfigured: () => true },
  })("lib/inventory.ts");

  const scoped = await getInventory("medicamento");
  assert.equal(scoped.error, false);
  assert.deepEqual(scoped.items.map((item) => item.id), ["medication"]);
  assert.deepEqual(scoped.archivedItems.map((item) => item.id), ["archived"]);
  assert.deepEqual(scoped.recentEntries.map((entry) => entry.id), ["archived-movement", "active-movement"]);
  const full = await getInventory();
  assert.equal(full.items.length, 2);
  assert.equal(full.recentEntries.length, 20);
  assert.ok(full.recentEntries.every((entry) => entry.kind === "item"));
});

test("the shared clock wakes at the Recife dose minute, suspends while hidden and catches up on return", () => {
  let clock = Date.parse("2026-10-27T08:59:59-03:00");
  const documentEvents = new Map();
  const windowEvents = new Map();
  const eventTarget = (events) => ({
    addEventListener: (event, callback) => events.set(event, callback),
    removeEventListener: (event) => events.delete(event),
  });
  const document = { ...eventTarget(documentEvents), hidden: false };
  let timer;
  let subscribe;
  let getSnapshot;
  const setTimer = (callback, delay) => {
    assert.equal(timer, undefined, "one shared timer");
    timer = { callback, delay };
    return timer;
  };
  const clearTimer = (id) => { if (timer === id) timer = undefined; };
  const { useCurrentTime } = sourceLoader({
    react: { useSyncExternalStore: (start, snapshot) => { subscribe = start; getSnapshot = snapshot; } },
  }, {
    Date: class extends Date { static now() { return clock; } },
    document, window: eventTarget(windowEvents),
    setTimeout: setTimer, clearTimeout: clearTimer, setInterval: setTimer, clearInterval: clearTimer,
  })("lib/use-current-time.ts");
  useCurrentTime();
  const updates = [];
  const unsubscribe = subscribe(() => updates.push(getSnapshot()));
  const second = subscribe(() => {});
  assert.equal(timer.delay, 1000);
  clock += 1000;
  const wake = timer.callback;
  timer = undefined;
  wake();
  assert.equal(updates.at(-1), Date.parse("2026-10-27T09:00:00-03:00"));
  document.hidden = true;
  documentEvents.get("visibilitychange")();
  assert.equal(timer, undefined);
  clock += 60_000;
  document.hidden = false;
  documentEvents.get("visibilitychange")();
  assert.equal(updates.at(-1), clock);
  clock += 7000;
  windowEvents.get("focus")();
  assert.equal(updates.at(-1), clock);
  assert.equal(timer.delay, 8000);
  unsubscribe();
  second();
  assert.equal(timer, undefined);
  assert.equal(documentEvents.size + windowEvents.size, 0);
});
