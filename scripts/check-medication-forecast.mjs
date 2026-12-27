// Emit read-only SQL that compares the database calculator with the app's
// TypeScript calculator. Run the output on a database with the migration applied.
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";
import ts from "typescript";

const modules = new Map();
function load(path) {
  if (modules.has(path)) return modules.get(path);
  const result = { exports: {} };
  const source = readFileSync(new URL(`../src/lib/${path}.ts`, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInThisContext(`(function(require,module,exports){${compiled}\n})`)(
    (name) => load(name.replace("@/lib/", "")), result, result.exports,
  );
  modules.set(path, result.exports);
  return result.exports;
}
const { getMedicationStockEstimate, projectMedicationRestock } = load("medication-stock");
const base = "2026-10-26T23:59:00-03:00";
const tabletIntake = (amount) => ({ unit: "comprimido", amount });
const regimen = (overrides = {}) => ({
  productForm: "Comprimido", intake: tabletIntake(1),
  dosage: { amount: 400, unit: "mg" },
  administrationRoute: "oral", customRoute: "",
  posology: { type: "daily", timesPerDay: 2, times: ["10:00", "21:00"], notes: "" },
  period: { type: "indefinite" }, ...overrides,
});
function item(medication = regimen(), overrides = {}) {
  return {
    kind: "medicamento", unit: "unidade", total: 23, hasEntries: true,
    lastRestockedAt: null, stockReferenceAt: base, medication,
    medicationHistory: [{ effectiveAt: base, medication, unit: "unidade" }], ...overrides,
  };
}
const fixtures = [];
function administrativeForecast(forecast, now) {
  if (forecast.status === "unavailable") return { status: "unavailable" };
  if (forecast.status !== "estimated") return forecast;
  // The administrative RPC counts days until replenishment is required. The
  // app displays days until the last available dose; these are separate dates.
  // Both calculators project doses strictly after the estimate.
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en", {
    timeZone: "America/Recife", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now).map(({ type, value }) => [type, value]));
  const today = `${parts.year}-${parts.month}-${parts.day}`;
  const daysLeft = Math.max(0, (Date.parse(forecast.buyDate) - Date.parse(today)) / 86_400_000);
  return {
    status: forecast.status, buyDate: forecast.buyDate, buyTime: forecast.buyTime,
    daysLeft, urgent: daysLeft <= 5, overdue: forecast.overdue,
    quantityPerDose: forecast.quantityPerDose, assumedUnitPerDose: forecast.assumedUnitPerDose,
    approximateTimes: forecast.approximateTimes,
  };
}
function add(name, record, at = "2026-10-27T21:00:00-03:00") {
  const now = new Date(at);
  const estimate = getMedicationStockEstimate(record, now);
  const forecast = estimate.status === "estimated" ? projectMedicationRestock(record, estimate.remaining, now) : null;
  const expected = estimate.status === "unavailable" ? { status: "unavailable" } : {
    status: estimate.status, remaining: estimate.remaining, consumed: estimate.consumed,
    doses: estimate.doses, referenceQuantity: estimate.referenceQuantity,
    exhausted: estimate.exhausted, scheduledReference: Boolean(estimate.scheduledReference),
    projectedReference: Boolean(estimate.projectedReference),
    forecast: administrativeForecast(forecast, now),
  };
  fixtures.push({ name, item: record, at, expected });
}
for (const time of ["09:59:59.999", "10:00:00", "10:00:00.001", "20:59:59.999", "21:00:00", "23:59:59.999"])
  add(`dose boundary ${time}`, item(), `2026-10-27T${time}-03:00`);
const daily = regimen({ posology: { type: "daily", timesPerDay: 1, times: ["10:00"], notes: "" } });
add("last tablet today, replenish tomorrow", item(daily, { total: 1 }), "2026-10-27T09:00:00-03:00");
add("today's dose already deducted, last tablet tomorrow", item(daily, { total: 2 }), "2026-10-27T10:00:00-03:00");
const weekly = regimen({ posology: { type: "weekly", timesPerDay: 1, times: ["10:00"], daysOfWeek: [2], notes: "" } });
add("last weekly tablet today, replenish next week", item(weekly, { total: 1 }), "2026-10-27T09:00:00-03:00");
add("reference dose already included", item(regimen(), { stockReferenceAt: "2026-10-27T10:00:00-03:00" }));
const standard = regimen({ dosage: undefined, intake: tabletIntake(0.25) });
add("single source tablet", item(standard));
add("explicit tablet without product form", item({ ...standard, productForm: undefined }));
add("upper case plural", item({ ...standard, productForm: "  COMPRIMIDOS " }));
for (const [name, change] of Object.entries({
  "no intake with legacy discount": { intake: undefined, stockPerDose: 2 },
  "legacy strength and generic unit": { intake: undefined, productForm: undefined },
  capsule: { productForm: "Cápsula" }, solution: { productForm: "Solução" },
  ambiguous: { productForm: "comprimido ou solução" },
  "conflicting intake": { intake: { amount: 1, unit: "mg", stockMode: "manual" } },
  "1 tablet with legacy deduction of 2": { intake: { ...tabletIntake(1), stockMode: "manual" }, stockPerDose: 2 },
  "half tablet with stale mirror": { intake: { ...tabletIntake(0.5), stockMode: "same" }, stockPerDose: 1 },
  "fractional tablet with legacy review mark and malformed fields": {
    intake: { ...tabletIntake(0.125), stockMode: {} }, stockPerDose: "invalid", stockReviewRequired: true,
  },
  "invalid intake numeric string": { intake: tabletIntake("1"), stockPerDose: 1 },
  "invalid intake precision": { intake: tabletIntake(0.0001), stockPerDose: 1 },
})) {
  const medication = regimen(change);
  add(name, item(medication));
  add("history " + name, item(standard, { medicationHistory: [
    { effectiveAt: base, medication, unit: "unidade" },
    { effectiveAt: "2026-10-27T15:00:00-03:00", medication: standard, unit: "unidade" },
  ] }));
}
for (const unit of ["ml", "mg", "gotas"]) {
  const medication = regimen({ intake: { ...tabletIntake(0.5), stockMode: "manual" }, stockPerDose: 2 });
  add(`tablet with stock in ${unit}`, item(medication, {
    unit, medicationHistory: [{ effectiveAt: base, medication, unit }],
  }));
}
add("fractional stock", item(regimen({ intake: tabletIntake(0.5) }), { total: 1.5 }));
add("partial dose cannot cover next administration", item(regimen({ intake: tabletIntake(2) }), { total: 3 }));
add("zero stock", item(regimen(), { total: 0 }));
add("exhausted", item(regimen(), { total: 1 }));
add("missing balance", item(regimen(), { hasEntries: false }));
add("future balance", item(regimen(), { stockReferenceAt: "2026-10-28T23:59:00-03:00" }));
add("missing history", item(regimen(), { medicationHistory: [] }));
add("history starts after balance", item(regimen(), {
  medicationHistory: [{ effectiveAt: "2026-10-27T08:00:00-03:00", medication: regimen(), unit: "unidade" }],
}));
add("changed unit", item(regimen(), { medicationHistory: [{ effectiveAt: base, medication: regimen(), unit: "ml" }] }));
add("unknown tablet amount", item(regimen({ stockPerDose: undefined })));
add("PRN", item(regimen({ posology: { type: "free", instructions: "Se necessário" } })));
add("missing times", item(regimen({ posology: { type: "daily", timesPerDay: 2 } })));
add("invalid times", item(regimen({ posology: { type: "daily", timesPerDay: 1, times: ["25:00"] } })));
add("empty weekdays", item(regimen({ posology: { type: "weekly", timesPerDay: 1, times: ["10:00"], daysOfWeek: [] } })));
add("covered finite treatment", item(regimen({ period: { type: "range", startDate: "2026-10-27", endDate: "2026-10-29" } })));
add("treatment already ended", item(regimen({ period: { type: "range", startDate: "2026-10-20", endDate: "2026-10-26" } })));
add("future treatment", item(regimen({ period: { type: "range", startDate: "2026-11-01", endDate: "2026-12-31" } })));
add("finite treatment runs out", item(regimen({ period: { type: "range", startDate: "2026-10-27", endDate: "2026-10-31" } }), { total: 4 }));
for (const time of ["09:00:00", "10:00:00", "20:59:59", "21:00:00"]) {
  add(`future closing adjustment ${time}`, item(regimen(), {
    hasEntries: false, stockReferenceAt: null,
    scheduledStockAdjustment: { quantity: 23, effectiveAt: base },
    medicationHistory: [{ effectiveAt: "2026-10-26T08:00:00-03:00", medication: regimen(), unit: "unidade" }],
  }), `2026-10-26T${time}-03:00`);
}
add("distant closing adjustment", item(regimen(), {
  hasEntries: false, stockReferenceAt: null,
  scheduledStockAdjustment: { quantity: 23, effectiveAt: "2026-10-29T23:59:00-03:00" },
}));
for (const changedAt of ["2026-10-27T10:00:00-03:00", "2026-10-27T15:00:00-03:00"]) {
  const next = regimen({ intake: tabletIntake(2) });
  add(`prospective change ${changedAt}`, item(next, {
    medicationHistory: [{ effectiveAt: base, medication: regimen(), unit: "unidade" },
      { effectiveAt: changedAt, medication: next, unit: "unidade" }],
  }));
}
add("unknown historical amount", item(regimen(), {
  medicationHistory: [{ effectiveAt: base, medication: regimen({ intake: undefined }), unit: "unidade" },
    { effectiveAt: "2026-10-27T15:00:00-03:00", medication: regimen(), unit: "unidade" }],
}));
add("unknown amount without intervening dose", item(regimen(), {
  medicationHistory: [{ effectiveAt: base, medication: regimen({ intake: undefined }), unit: "unidade" },
    { effectiveAt: "2026-10-27T09:00:00-03:00", medication: regimen(), unit: "unidade" }],
}));
add("PRN historical interval", item(regimen(), {
  medicationHistory: [{ effectiveAt: base, medication: regimen({ posology: { type: "free", instructions: "Se necessário" } }), unit: "unidade" },
    { effectiveAt: "2026-10-27T09:00:00-03:00", medication: regimen(), unit: "unidade" }],
}));
add("same time versions", item(regimen({ intake: tabletIntake(2) }), {
  medicationHistory: [{ effectiveAt: base, medication: regimen(), unit: "unidade" },
    { effectiveAt: "2026-10-27T10:00:00-03:00", medication: regimen({ intake: tabletIntake(3) }), unit: "unidade" },
    { effectiveAt: "2026-10-27T10:00:00-03:00", medication: regimen({ intake: tabletIntake(2) }), unit: "unidade" }],
}));
for (const [unit, dosage] of [["ml", { amount: 10, unit: "ml" }], ["mg", { amount: 0.5, unit: "g" }], ["unidade", { amount: 2, unit: "cápsulas" }]]) {
  const medication = regimen({ intake: undefined, dosage });
  add(`unconfirmed strength ${unit}`, item(medication, {
    unit, total: 5000, medicationHistory: [{ effectiveAt: base, medication, unit }],
  }));
}
for (let seed = 0; seed < 56; seed++) {
  const medication = regimen({ intake: tabletIntake(seed % 3 === 0 ? 0.5 : 2),
    posology: { type: "weekly", timesPerDay: 2, times: ["10:00", "21:00"],
      daysOfWeek: [seed % 7, (seed + 2) % 7, seed % 7] },
  });
  const from = new Date(`2028-02-${String(1 + seed % 25).padStart(2, "0")}T${seed % 2 ? "10:00:00" : "23:59:00"}-03:00`);
  const to = new Date(from.getTime() + (1 + seed * 11) * 86400000 + 6 * 3600000);
  add(`weekly leap-day and partial-day ${seed}`, item(medication, {
    total: 1000, stockReferenceAt: from.toISOString(),
    medicationHistory: [{ effectiveAt: from.toISOString(), medication, unit: "unidade" }],
  }), to.toISOString());
}
const physicalCountRegimen = regimen({
  intake: tabletIntake(0.5),
  posology: { type: "daily", timesPerDay: 1, times: ["10:00"], notes: "" },
});
const physicalCountHistory = [
  { effectiveAt: base, medication: { ...physicalCountRegimen, intake: undefined }, unit: "unidade" },
  { effectiveAt: "2026-10-27T15:00:00-03:00", medication: physicalCountRegimen, unit: "unidade" },
];
add("confirmed current intake estimates stock despite a gap in older snapshots",
  item(physicalCountRegimen, { medicationHistory: physicalCountHistory }), "2026-10-28T10:00:00-03:00");
for (const reference of ["2026-10-28T09:59:59.999999-03:00", "2026-10-28T10:00:00-03:00", "2026-10-28T10:00:00.000001-03:00"]) {
  for (const now of ["2026-10-28T10:00:00-03:00", "2026-10-28T10:00:00.001-03:00", "2026-10-29T10:00:00-03:00"]) {
    for (const total of [0, 1.625]) {
      add(`physical count ${total} at ${reference}, as of ${now}`, item(physicalCountRegimen, {
        medicationHistory: physicalCountHistory, stockReferenceAt: reference, total,
      }), now);
    }
  }
}
add("a current regimen estimates stock without snapshots",
  item(physicalCountRegimen, { medicationHistory: undefined }));

const cutover = "2026-10-28T10:00:00-03:00";
const projectedItem = item(physicalCountRegimen, { projectionCheckpoints: [
  { effectiveAt: "2026-10-27T15:00:00-03:00", quantity: 22, unit: "unidade", stockReferenceAt: base, stockReferenceQuantity: 23 },
  { effectiveAt: cutover, quantity: 1.625, unit: "unidade", stockReferenceAt: base, stockReferenceQuantity: 23 },
] });
for (const at of ["2026-10-28T09:59:59.999-03:00", cutover, "2026-10-28T10:00:00.001-03:00", "2026-10-29T10:00:00-03:00"]) {
  add("checkpoint cutover " + at, projectedItem, at);
}
add("a valid zero checkpoint is still a projected balance", { ...projectedItem,
  projectionCheckpoints: [{ ...projectedItem.projectionCheckpoints[1], quantity: 0 }],
}, cutover);
add("a physical zero at the checkpoint wins", { ...projectedItem, total: 0, stockReferenceAt: cutover }, cutover);
add("changed physical reference invalidates the derived balance", { ...projectedItem, total: 3 }, cutover);
add("invalid previous regimen requires physical count", { ...projectedItem,
  projectionCheckpoints: [{ ...projectedItem.projectionCheckpoints[1], quantity: null }],
}, cutover);

// Only generated, synthetic fixtures are emitted; no credentials or live rows.
console.log(`do $parity$
declare fixture jsonb; actual jsonb; expected jsonb; checked integer := 0; failures jsonb := '[]'::jsonb;
begin
  for fixture in select value from jsonb_array_elements($fixtures$${JSON.stringify(fixtures)}$fixtures$::jsonb) loop
    expected := fixture->'expected';
    actual := inventory_internal.medication_stock_forecast(fixture->'item',(fixture->>'at')::timestamptz);
    if expected->>'status' = 'unavailable' then
      actual := jsonb_build_object('status',actual->>'status');
    else
      actual := actual - 'referenceAt';
      if expected #>> '{forecast,status}' = 'unavailable' then
        actual := jsonb_set(actual,'{forecast}',jsonb_build_object('status',actual #>> '{forecast,status}'));
      end if;
    end if;
    if actual is distinct from expected then
      failures := failures || jsonb_build_array(jsonb_build_object('name',fixture->>'name','expected',expected,'actual',actual));
    end if;
    checked := checked + 1;
  end loop;
  if jsonb_array_length(failures)>0 then raise exception 'Forecast parity failures: %',failures; end if;
  raise notice '% app/database forecast fixtures passed',checked;
end;
$parity$;`);
