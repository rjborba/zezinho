import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInThisContext } from "node:vm";
import ts from "typescript";

function load(path) {
  const result = { exports: {} };
  const source = readFileSync(new URL(`../src/lib/${path}.ts`, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInThisContext(`(function(require,module,exports){${compiled}\n})`)((name) => load(name.replace("@/lib/", "")), result, result.exports);
  return result.exports;
}
const { getMedicationStockEstimate: estimate, projectMedicationRestock: project, medicationStockUrgency: urgency } = load("medication-stock");
const forecast = (item, now) => {
  const current = estimate(item, now);
  return current.status === "estimated" ? project(item, current.remaining, now) : current;
};
const tabletIntake = (amount) => ({ unit: "comprimido", amount });
const regimen = (overrides = {}) => ({
  productForm: "Comprimido", intake: tabletIntake(1),
  dosage: { amount: 400, unit: "mg" }, administrationRoute: "oral", customRoute: "",
  posology: { type: "daily", timesPerDay: 2, times: ["10:00", "21:00"], notes: "" }, period: { type: "indefinite" }, ...overrides,
});
const version = (effectiveAt, medication, unit = "unidade") => ({ effectiveAt, medication, unit });
const base = "2026-10-26T23:59:00-03:00";
const item = (overrides = {}) => ({
  kind: "medicamento", unit: "unidade", total: 23, hasEntries: true, lastRestockedAt: null,
  stockReferenceAt: base, medication: regimen(), medicationHistory: [version(base, regimen())], ...overrides,
});
const at = (date) => new Date(date + "-03:00");

test("23 aciclovir tablets become 22 and 21 only as the next day's exact dose times pass", () => {
  for (const [time, remaining, doses] of [["09:59:59",23,0],["10:00:00",22,1],["20:59:59",22,1],["21:00:00",21,2]]) {
    const result = estimate(item(), at(`2026-10-27T${time}`));
    assert.equal(result.status, "estimated");
    assert.equal(result.remaining, remaining);
    assert.equal(result.doses, doses);
    assert.equal(result.referenceQuantity, 23);
  }
  assert.equal(estimate(item(), new Date(base)).remaining, 23);
  assert.equal(estimate(item(), at("2026-10-26T21:00:00")).status, "unavailable");
});

test("reference-time doses are already included in the recorded balance and midnight uses Recife", () => {
  const medication = regimen({ posology: { type: "daily", timesPerDay: 2, times: ["00:00", "23:59"], notes: "" } });
  const record = item({ stockReferenceAt: "2026-12-31T23:59:00-03:00", medication, medicationHistory: [version(base, medication)] });
  assert.equal(estimate(record, at("2026-12-31T23:59:00")).remaining, 23);
  assert.equal(estimate(record, new Date("2027-01-01T02:59:59.999Z")).remaining, 23);
  assert.equal(estimate(record, new Date("2027-01-01T03:00:00Z")).remaining, 22);
});

test("weekly schedules and inclusive treatment periods skip off days and stop consumption after treatment", () => {
  const medication = regimen({ posology: { type: "weekly", timesPerDay: 2, times: ["10:00", "21:00"], daysOfWeek: [2,4], notes: "" }, period: { type: "range", startDate: "2026-10-27", endDate: "2026-10-29" } });
  const record = item({ medication, medicationHistory: [version(base, medication)] });
  assert.equal(estimate(record, at("2026-10-28T23:59:00")).remaining, 21);
  assert.equal(estimate(record, at("2027-01-01T23:59:00")).remaining, 19);
});

test("missing per-dose amounts are not inferred from mg, PRN never auto-decrements and incomplete schedules stay explicit", () => {
  for (const medication of [regimen({ intake: undefined }), regimen({ posology: { type: "free", instructions: "Se necessário" } }), regimen({ posology: { type: "daily", timesPerDay: 2, notes: "" } })]) {
    assert.equal(estimate(item({ medication, medicationHistory: [version(base, medication)] }), at("2026-10-27T23:59:00")).status, "unavailable");
  }
  assert.equal(estimate(item({ hasEntries: false }), at("2026-10-27T23:59:00")).status, "unavailable");
  assert.equal(estimate(item({ medicationHistory: [] }), at("2026-10-27T23:59:00")).remaining, 21);
  assert.equal(estimate(item({ medicationHistory: [version("2026-10-27T00:00:00-03:00", regimen())] }), at("2026-10-27T23:59:00")).remaining, 21);
});

const checkpoint = (effectiveAt, quantity, stockReferenceQuantity = 23, unit = "unidade") => ({
  effectiveAt, quantity, stockReferenceAt: base, stockReferenceQuantity, unit,
});

test("multiple edits use the latest valid projected balance and never rewrite an item", () => {
  const next = regimen({ intake: tabletIntake(2), posology: { type: "daily", timesPerDay: 1, times: ["18:00"], notes: "" } });
  const first = checkpoint("2026-10-27T10:00:00-03:00", 22);
  const second = checkpoint("2026-10-28T18:00:00-03:00", 18);
  const record = item({ medication: next, projectionCheckpoints: [second, first] });
  const before = JSON.stringify(record);
  assert.equal(estimate(record, at("2026-10-27T19:00:00")).remaining, 20);
  const result = estimate(record, at("2026-10-28T18:00:00"));
  assert.equal(result.remaining, 18);
  assert.equal(result.doses, 0);
  assert.equal(result.projectedReference, true);
  assert.equal(estimate(record, at("2026-10-29T18:00:00")).remaining, 16);
  assert.equal(JSON.stringify(record), before);
});

test("a new balance resets consumption while preserving prior regimen versions", () => {
  const record = item({ total: 50, stockReferenceAt: "2026-10-28T12:00:00-03:00" });
  assert.equal(estimate(record, at("2026-10-28T21:00:00")).remaining, 49);
  assert.equal(estimate(record, at("2026-10-29T10:00:00")).remaining, 48);
});

test("an unestimable future transition requires a new balance and never converts units", () => {
  const changedAt = "2026-10-28T15:00:00-03:00";
  const now = at("2026-10-29T21:00:00");
  for (const boundary of [checkpoint(changedAt, null), checkpoint(changedAt, 3, 23, "ml")]) {
    const record = item({ projectionCheckpoints: [boundary] });
    assert.equal(estimate(record, now).reason, "countRequired");
    assert.equal(estimate({ ...record, stockReferenceAt: changedAt, total: 0 }, now).remaining, 0);
  }
  const changedReference = item({ total: 10, projectionCheckpoints: [checkpoint(changedAt, 15)] });
  assert.equal(estimate(changedReference, now).remaining, 4);
});

test("fractional doses remain fractional and exhausted stock clamps at zero without losing predicted consumption", () => {
  const medication = regimen({ intake: tabletIntake(0.5) });
  const record = item({ total: 1.5, medication, medicationHistory: [version(base, medication)] });
  assert.equal(estimate(record, at("2026-10-27T10:00:00")).remaining, 1);
  const result = estimate(record, at("2026-10-29T21:00:00"));
  assert.equal(result.remaining, 0);
  assert.equal(result.consumed, 3);
  assert.equal(result.exhausted, true);
});

test("large date ranges use full-week arithmetic and forecasts use the checkpoint balance after a schedule change", () => {
  const historic = item({ stockReferenceAt: "0001-01-01T00:00:00-03:00", medicationHistory: [version("0001-01-01T00:00:00-03:00", regimen())] });
  const result = estimate(historic, at("9999-12-30T23:59:59"));
  assert.equal(result.status, "estimated");
  assert.ok(result.doses > 7_000_000);
  const next = regimen({ posology: { type: "daily", timesPerDay: 1, times: ["18:00"], notes: "" } });
  const record = item({ total: 3, medication: next, projectionCheckpoints: [checkpoint("2026-10-27T15:00:00-03:00", 2, 3)] });
  const prediction = forecast(record, at("2026-10-27T19:00:00"));
  assert.equal(prediction.buyDate, "2026-10-29");
  assert.equal(prediction.buyTime, "18:00");
});

test("full-week arithmetic agrees with counting each dose across leap days and arbitrary partial-day bounds", () => {
  for (let seed = 0; seed < 28; seed++) {
    const lower = at(`2028-02-${String(1 + seed % 25).padStart(2,"0")}T${seed % 2 ? "10:00:00" : "23:59:00"}`);
    const upper = new Date(lower.getTime() + (1 + seed * 11) * 86_400_000 + 6 * 3_600_000);
    const daysOfWeek = [seed % 7, (seed + 2) % 7, (seed + 5) % 7];
    const medication = regimen({ intake: tabletIntake(0.5), posology: { type: "weekly", timesPerDay: 2, times: ["10:00", "21:00"], daysOfWeek, notes: "" } });
    const record = item({ total: 1000, stockReferenceAt: lower.toISOString(), medication, medicationHistory: [version(lower.toISOString(), medication)] });
    let expected = 0;
    const date = new Date(lower.getTime() - 3 * 3_600_000).toISOString().slice(0,10);
    for (let day = new Date(`${date}T00:00:00Z`).getTime(); day <= upper.getTime(); day += 86_400_000) {
      if (!daysOfWeek.includes(new Date(day).getUTCDay())) continue;
      for (const time of ["10:00", "21:00"]) {
        const dose = at(`${new Date(day).toISOString().slice(0,10)}T${time}:00`);
        if (dose > lower && dose <= upper) expected++;
      }
    }
    const result = estimate(record, upper);
    assert.equal(result.doses, expected, String(seed));
    assert.equal(result.remaining, 1000 - expected * 0.5);
  }
});

test("today's scheduled closing adjustment projects current stock without counting future purchases", () => {
  const record = item({ hasEntries: false, total: 0, stockReferenceAt: null,
    scheduledStockAdjustment: { quantity: 23, effectiveAt: base },
    medicationHistory: [version("2026-10-26T08:00:00-03:00", regimen())] });
  const before = JSON.stringify(record);
  for (const [time, remaining, doses] of [["09:00:00",25,2],["10:00:00",24,1],["20:59:59",24,1],["21:00:00",23,0],["23:59:00",23,0]]) {
    const result = estimate(record, at(`2026-10-26T${time}`));
    assert.equal(result.status, "estimated");
    assert.equal(result.remaining, remaining);
    assert.equal(result.doses, doses);
    assert.equal(Boolean(result.scheduledReference), time !== "23:59:00");
  }
  assert.equal(estimate(record, at("2026-10-27T10:00:00")).remaining, 22);
  assert.equal(forecast(record, at("2026-10-26T20:00:00")).buyDate, "2026-11-07");
  assert.equal(forecast(record, at("2026-10-26T20:00:00")).buyTime, "21:00");
  assert.equal(JSON.stringify(record), before);
  assert.equal(estimate({ ...record, scheduledStockAdjustment: undefined }, at("2026-10-26T20:00:00")).status, "unavailable");
  assert.equal(estimate(record, at("2026-10-25T20:00:00")).status, "unavailable");
  assert.equal(estimate({ ...record, medication: regimen({ intake: undefined }) }, at("2026-10-26T20:00:00")).status, "unavailable");
  assert.equal(estimate({ ...record, medicationHistory: [version("2026-10-26T21:00:00-03:00", regimen())] }, at("2026-10-26T20:00:00")).remaining, 24);
});

test("stock alerts use exclusive severity bands with inclusive 1, 3 and 5 day boundaries", () => {
  for (const [daysLeft, expected] of [[0,"critical"],[1,"critical"],[2,"soon"],[3,"soon"],[4,"week"],[5,"week"],[6,null],[7,null],[8,null],[100,null]]) {
    assert.equal(urgency({ status: "estimated", daysLeft, overdue: false }), expected);
  }
  assert.equal(urgency({ status: "estimated", daysLeft: 9, overdue: true }), "critical");
  assert.equal(urgency(null, true), "critical");
  for (const status of ["covered", "ended", "unavailable"]) assert.equal(urgency({ status }), null);
  assert.equal(urgency(null), null);
});

test("the refill deadline includes the next dose even a fraction of a second before it", () => {
  const record = item({ total: 1 });
  assert.equal(forecast(record, at("2026-10-27T09:59:59.500")).buyTime, "21:00");
  assert.equal(forecast(record, at("2026-10-27T10:00:00.000")).buyTime, "21:00");
  assert.equal(forecast(item({ total: 2 }), at("2026-10-27T10:00:00.000")).buyTime, "10:00");
  assert.equal(forecast(item({ total: 2 }), at("2026-10-27T10:00:00.000")).buyDate, "2026-10-28");
});

test("only a valid current tablet intake can consume stock", () => {
  const intake = { unit: "comprimido", amount: 0.5, stockMode: "same" };
  const half = regimen({ productForm: undefined, stockPerDose: 0.5, intake, dosage: undefined });
  const now = at("2026-10-27T21:00:00");
  const record = (medication) => item({ medication, medicationHistory: [version(base, medication)] });
  assert.equal(estimate(record(half), now).remaining, 22);
  assert.equal(estimate(record({ ...half, intake: { ...intake, stockMode: "manual" }, stockPerDose: 1 }), now).remaining, 22);
  for (const changes of [
    { productForm: "Cápsula" }, { productForm: "Solução" }, { productForm: "comprimido ou solução" },
    { intake: undefined, dosage: { unit: "mg", amount: 500 } }, { productForm: "Comprimidos", intake: undefined },
    { productForm: "Comprimido", intake: { ...intake, unit: "mg" } }, { intake: { ...intake, amount: 0 } },
  ]) {
    const medication = { ...half, ...changes };
    assert.equal(estimate(record(medication), now).status, "unavailable", JSON.stringify(changes));
    assert.notEqual(forecast({ ...record(medication), medicationHistory: undefined }, now)?.status, "estimated");
    assert.equal(estimate(item({ medication: half, medicationHistory: [version(base, medication),
      version("2026-10-27T15:00:00-03:00", half)] }), now).remaining, 22);
  }
});


test("current and historical tablet doses use intake alone despite obsolete stock metadata", () => {
  const now = at("2026-10-27T21:00:00");
  for (const amount of [1, 0.5, 0.125]) {
    const legacy = regimen({ intake: { unit: "comprimido", amount, stockMode: "manual" },
      stockPerDose: 2, stockReviewRequired: true });
    const current = regimen({ intake: { unit: "comprimido", amount } });
    const record = item({ medication: current, medicationHistory: [
      version(base, legacy), version("2026-10-27T15:00:00-03:00", current),
    ] });
    assert.equal(estimate(record, now).remaining, 23 - 2 * amount);
    assert.equal(project({ ...record, medication: legacy }, record.total, now).quantityPerDose, amount);
    assert.equal(estimate({ ...record, medication: legacy, unit: "ml" }, now).status, "unavailable");
    assert.equal(estimate({ ...record, hasEntries: false }, now).status, "unavailable");
  }
});

test("a real count overrides the estimate made despite old missing intake", () => {
  const medication = regimen({ intake: tabletIntake(0.5),
    posology: { type: "daily", timesPerDay: 1, times: ["10:00"], notes: "" },
  });
  const record = item({ medication, medicationHistory: [
    version(base, { ...medication, intake: undefined }),
    version("2026-10-27T15:00:00-03:00", medication),
  ] });
  const stockReferenceAt = "2026-10-28T10:00:00.000-03:00";
  const now = new Date(stockReferenceAt);
  assert.equal(estimate(record, now).remaining, 22);
  assert.equal(forecast(record, now).status, "estimated");
  const counted = { ...record, stockReferenceAt, total: 1.625 };
  assert.equal(estimate(counted, now).remaining, 1.625);
  assert.equal(estimate(counted, now).doses, 0);
  const nextDose = at("2026-10-29T10:00:00");
  assert.equal(estimate(counted, nextDose).remaining, 1.125);
  assert.equal(forecast(counted, nextDose).buyDate, "2026-11-01");
  assert.equal(estimate({ ...counted, total: 0 }, now).exhausted, true);
});

test("projection uses the current regimen from a real balance even without historical snapshots", () => {
  const record = item({ medicationHistory: undefined, total: 5 });
  assert.equal(estimate(record, at("2026-10-27T10:00:00")).remaining, 4);
});

test("a checkpoint carries the old dose through the exact boundary and a later physical count supersedes it", () => {
  const reference = "2026-10-27T10:00:00-03:00";
  const record = item({
    medication: regimen({ intake: tabletIntake(0.5) }),
    projectionCheckpoints: [{ effectiveAt: reference, quantity: 1.625, unit: "unidade", stockReferenceAt: base, stockReferenceQuantity: 23 }],
  });
  assert.equal(estimate(record, new Date(reference)).remaining, 1.625);
  assert.equal(estimate(record, at("2026-10-27T21:00:00")).remaining, 1.125);
  assert.equal(estimate({ ...record, total: 0, stockReferenceAt: "2026-10-27T12:00:00-03:00" }, at("2026-10-27T21:00:00")).remaining, 0);
  const gap = { ...record.projectionCheckpoints[0], quantity: null };
  assert.equal(estimate({ ...record, projectionCheckpoints: [gap] }, at("2026-10-27T21:00:00")).status, "unavailable");
});
