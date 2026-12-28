import { entryTime } from "@/lib/entry-dates";
import { isTablet, validAmount } from "@/lib/medications";
import type { InventoryItem, MedicationDetails, StockUnit } from "@/lib/types";

export type MedicationStock = Pick<InventoryItem, "kind" | "medication" | "unit" | "total" | "hasEntries" | "lastRestockedAt" | "stockReferenceAt" | "projectionCheckpoints" | "scheduledStockAdjustment">;

type ForecastBasis = {
  quantityPerDose: number;
  assumedUnitPerDose: boolean;
  approximateTimes: boolean;
};

export type MedicationRestockForecast =
  | ({ status: "estimated"; buyDate: string; buyTime: string | null; lastCoveredDate: string | null; daysLeft: number; urgent: boolean; overdue: boolean } & ForecastBasis)
  | ({ status: "covered"; endDate: string } & ForecastBasis)
  | { status: "ended" }
  | { status: "unavailable"; message: string };

const DAY_MS = 86_400_000;
const localDateFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Recife", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

function calendarDay(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
    ? date.getTime() / DAY_MS : null;
}

function localCalendar(date: Date): { day: number; seconds: number } | null {
  if (!Number.isFinite(date.getTime())) return null;
  const parts = Object.fromEntries(localDateFormat.formatToParts(date).map((part) => [part.type, part.value]));
  const day = calendarDay(`${parts.year.padStart(4, "0")}-${parts.month}-${parts.day}`);
  return day === null ? null : { day, seconds: Number(parts.hour) * 3600 + Number(parts.minute) * 60 + Number(parts.second) };
}

export function medicationStockPerDose(medication: MedicationDetails, unit: StockUnit) {
  const { intake } = medication;
  if (unit !== "unidade" || !isTablet(medication) || intake?.unit !== "comprimido"
    || !validAmount(intake.amount)) return null;
  return { quantity: intake.amount, assumed: false };
}

export function projectMedicationRestock(
  item: Pick<MedicationStock, "kind" | "medication" | "unit">,
  remaining: number,
  now: Date,
): MedicationRestockForecast | null {
  const medication = item.medication;
  if (item.kind !== "medicamento" || !medication) return null;
  const unavailable = (message: string): MedicationRestockForecast => ({ status: "unavailable", message });
  const today = localCalendar(now);
  if (!today) return unavailable("Não foi possível calcular a data da próxima compra.");

  const period = medication.period;
  const start = period.type === "range" ? calendarDay(period.startDate) : null;
  const end = period.type === "range" ? calendarDay(period.endDate) : null;
  if (period.type === "range" && (start === null || end === null || start > end)) {
    return unavailable("Revise as datas do período de uso para calcular a próxima compra.");
  }
  if (end !== null && end < today.day) return { status: "ended" };
  if (!Number.isFinite(remaining) || remaining < 0) {
    return unavailable("Revise a quantidade do saldo estimado.");
  }

  const posology = medication.posology;
  if (posology.type === "free") return unavailable("Use uma posologia diária ou por dias da semana para calcular a próxima compra.");
  const frequency = posology.timesPerDay;
  const days = posology.type === "daily" ? [0, 1, 2, 3, 4, 5, 6] : [...new Set(posology.daysOfWeek)];
  if (!Number.isInteger(frequency) || frequency < 1 || frequency > 99 || !days.length || days.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) {
    return unavailable("Revise a frequência da posologia para calcular a próxima compra.");
  }
  if (item.unit !== "unidade") return unavailable("A previsão de comprimidos exige estoque em unidades.");
  const consumption = medicationStockPerDose(medication, item.unit);
  if (!consumption) return unavailable("Informe a quantidade de comprimidos por tomada para calcular a previsão.");

  const times = posology.times;
  if (!times || times.length !== frequency || times.some((time) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))) {
    return unavailable("Revise os horários das doses para calcular a próxima compra.");
  }
  const slots = times.map((time) => Number(time.slice(0, 2)) * 3600 + Number(time.slice(3)) * 60).sort((a, b) => a - b);
  const basis: ForecastBasis = { quantityPerDose: consumption.quantity, assumedUnitPerDose: consumption.assumed, approximateTimes: false };
  const firstDay = Math.max(today.day, start ?? today.day);
  const isScheduledDay = (day: number) => days.includes(((day + 4) % 7 + 7) % 7);
  const firstSlots = isScheduledDay(firstDay)
    ? slots.filter((seconds) => firstDay !== today.day || seconds > today.seconds + now.getUTCMilliseconds() / 1000)
    : [];
  const firstDayDoses = firstSlots.length;
  const coveredDoses = Math.floor(remaining / consumption.quantity + 1e-9);
  if (!Number.isSafeInteger(coveredDoses)) return unavailable("A quantidade é muito grande para estimar uma data de compra.");

  const doseAt = (index: number): { day: number; seconds: number | null } => {
    if (index < firstDayDoses) return { day: firstDay, seconds: firstSlots[index] };
    let doseIndex = index;
    doseIndex -= firstDayDoses;
    const dosesPerWeek = frequency * days.length;
    // Skip full weeks in constant time, even for large stock quantities.
    const fullWeeks = Math.floor(doseIndex / dosesPerWeek);
    doseIndex %= dosesPerWeek;
    let day = firstDay + 1 + fullWeeks * 7;
    for (let offset = 0; offset < 7; offset += 1) {
      if (!isScheduledDay(day)) {
        day += 1;
        continue;
      }
      if (doseIndex < frequency) {
        return { day, seconds: slots[doseIndex] };
      }
      doseIndex -= frequency;
      day += 1;
    }
    return { day, seconds: null };
  };
  const { day: buyDay, seconds: buySeconds } = doseAt(coveredDoses);
  // The first dose the current stock cannot cover is the buy-by deadline.
  // No refill is needed when that dose falls after the treatment's end.
  if (end !== null && buyDay > end) return { status: "covered", endDate: period.type === "range" ? period.endDate : "", ...basis };
  const buyDate = new Date(buyDay * DAY_MS);
  if (!Number.isFinite(buyDate.getTime()) || buyDate.getUTCFullYear() > 9999) {
    return unavailable("A quantidade é muito grande para estimar uma data de compra.");
  }
  // Coverage ends at the last available dose, which can be on the same day
  // as the first uncovered dose or several days earlier for weekly schedules.
  const lastCoveredDay = coveredDoses > 0 ? doseAt(coveredDoses - 1).day : null;
  const lastCoveredDate = lastCoveredDay === null ? null : new Date(lastCoveredDay * DAY_MS).toISOString().slice(0, 10);
  const daysLeft = Math.max(0, (lastCoveredDay ?? today.day) - today.day);
  const buyTime = buySeconds === null ? null : `${String(Math.floor(buySeconds / 3600)).padStart(2, "0")}:${String(Math.floor(buySeconds % 3600 / 60)).padStart(2, "0")}`;
  return {
    status: "estimated", buyDate: buyDate.toISOString().slice(0, 10), buyTime, lastCoveredDate,
    daysLeft, urgent: daysLeft <= 5,
    overdue: false,
    ...basis,
  };
}

export type MedicationStockEstimate =
  | { status: "estimated"; remaining: number; consumed: number; doses: number; referenceAt: string; referenceQuantity: number; exhausted: boolean; scheduledReference?: boolean; projectedReference?: boolean }
  | { status: "unavailable"; message: string; reason?: "countRequired" };

// Count scheduled doses in constant time, independent of elapsed days.
function countDoses(medication: MedicationDetails, from: number, to: number, includeFrom: boolean, includeTo: boolean): number | null {
  const lower = localCalendar(new Date(Math.floor(from)));
  const upper = localCalendar(new Date(Math.floor(to)));
  const posology = medication.posology;
  if (!lower || !upper || posology.type === "free") return null;
  const frequency = posology.timesPerDay;
  const times = posology.times;
  const weekdays = posology.type === "daily" ? [0, 1, 2, 3, 4, 5, 6] : [...new Set(posology.daysOfWeek)];
  if (!Number.isInteger(frequency) || frequency < 1 || frequency > 99 || !times || times.length !== frequency
    || times.some((time) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
    || !weekdays.length || weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) return null;
  const slots = times.map((time) => Number(time.slice(0, 2)) * 3600 + Number(time.slice(3)) * 60);
  const period = medication.period;
  const start = period.type === "range" ? calendarDay(period.startDate) : lower.day;
  const end = period.type === "range" ? calendarDay(period.endDate) : upper.day;
  if (start === null || end === null || start > end) return null;
  const first = Math.max(lower.day, start);
  const last = Math.min(upper.day, end);
  if (first > last) return 0;
  const scheduled = (day: number) => weekdays.includes(((day + 4) % 7 + 7) % 7);
  const lowerSeconds = lower.seconds + ((from % 1000 + 1000) % 1000) / 1000;
  const upperSeconds = upper.seconds + ((to % 1000 + 1000) % 1000) / 1000;
  const boundary = (day: number) => scheduled(day) ? slots.filter((slot) =>
    (day !== lower.day || (includeFrom ? slot >= lowerSeconds : slot > lowerSeconds))
    && (day !== upper.day || (includeTo ? slot <= upperSeconds : slot < upperSeconds))).length : 0;
  if (first === last) return boundary(first);
  const middleDays = last - first - 1;
  let count = boundary(first) + boundary(last) + Math.floor(middleDays / 7) * weekdays.length * frequency;
  for (let offset = 0; offset < middleDays % 7; offset++) {
    if (scheduled(first + 1 + offset)) count += frequency;
  }
  return count;
}

export function getMedicationStockEstimate(item: MedicationStock, now: Date): MedicationStockEstimate {
  const unavailable = (message: string): MedicationStockEstimate => ({ status: "unavailable", message });
  const countRequired = (message: string): MedicationStockEstimate => ({ status: "unavailable", message, reason: "countRequired" });
  if (item.kind !== "medicamento" || !item.medication || !isTablet(item.medication)) {
    return unavailable("Saldo manual. Confira a quantidade em estoque.");
  }
  const scheduled = !item.hasEntries ? item.scheduledStockAdjustment : undefined;
  let referenceAt = scheduled?.effectiveAt ?? item.stockReferenceAt ?? item.lastRestockedAt;
  let referenceQuantity = scheduled?.quantity ?? item.total;
  const current = now.getTime();
  if (item.medication.posology.type === "free") return unavailable("Uso conforme necessidade: sem previsão automática. Confira o saldo manualmente.");
  if (item.unit !== "unidade") return unavailable("A previsão de comprimidos exige estoque em unidades.");
  const currentConsumption = medicationStockPerDose(item.medication, item.unit);
  if (!currentConsumption) return unavailable("Informe a quantidade por tomada no cadastro para calcular a estimativa.");
  if (Number.isFinite(current) && countDoses(item.medication, current, current, false, false) === null) {
    return unavailable("Revise a frequência, os horários e o período da posologia.");
  }
  if ((!item.hasEntries && !scheduled) || !referenceAt) return countRequired("Informe o saldo contado para calcular a estimativa.");
  let reference = entryTime(referenceAt);
  // Only today's expected closing balance may be projected back to now. Do not
  // treat distant adjustments or future purchases as current stock.
  const projectBack = scheduled !== undefined && reference > current;
  if (!Number.isFinite(reference) || !Number.isFinite(current) || (!scheduled && reference > current)
    || (projectBack && localCalendar(new Date(reference))?.day !== localCalendar(now)?.day)
    || !Number.isFinite(referenceQuantity) || referenceQuantity < 0) {
    return unavailable("O saldo de referência ainda não está em vigor ou precisa de revisão.");
  }
  // The last eligible change closes the previous regimen through its effective
  // instant. A physical entry at the same instant takes priority.
  const checkpoint = !scheduled ? (item.projectionCheckpoints ?? [])
    .map((value) => ({ ...value, at: entryTime(value.effectiveAt) }))
    .filter(({ at }) => at > reference && at <= current)
    .sort((a, b) => b.at - a.at)[0] : undefined;
  let projectedReference = false;
  if (checkpoint) {
    if (checkpoint.quantity === null || checkpoint.unit !== item.unit) {
      return countRequired("Não há saldo estimável na última mudança de posologia. Informe o saldo contado agora.");
    }
    if (Number.isFinite(checkpoint.quantity) && checkpoint.quantity >= 0
      && checkpoint.stockReferenceQuantity === referenceQuantity && checkpoint.stockReferenceAt
      && entryTime(checkpoint.stockReferenceAt) === reference) {
      referenceAt = checkpoint.effectiveAt;
      reference = checkpoint.at;
      referenceQuantity = checkpoint.quantity;
      projectedReference = true;
    }
  }
  const doses = countDoses(item.medication, Math.min(reference, current), Math.max(reference, current), false, true);
  if (doses === null) return unavailable("Revise a frequência, os horários e o período da posologia.");
  const consumed = doses * currentConsumption.quantity;
  if (!Number.isSafeInteger(doses) || !Number.isFinite(consumed)) return unavailable("Quantidade muito grande para calcular a estimativa.");
  const remaining = Math.max(0, Math.round((referenceQuantity + (projectBack ? consumed : -consumed)) * 1e9) / 1e9);
  return { status: "estimated", remaining, consumed, doses, referenceAt, referenceQuantity, exhausted: remaining === 0,
    ...(projectBack ? { scheduledReference: true } : {}),
    ...(projectedReference ? { projectedReference: true } : {}) };
}

export function medicationStockUrgency(forecast: MedicationRestockForecast | null, exhausted = false): "critical" | "soon" | "week" | null {
  if (exhausted) return "critical";
  if (forecast?.status !== "estimated") return null;
  if (forecast.overdue || forecast.daysLeft <= 1) return "critical";
  if (forecast.daysLeft <= 3) return "soon";
  return forecast.daysLeft <= 5 ? "week" : null;
}

export function medicationRows(items: InventoryItem[], date: Date | null) {
  return items
    .map((item) => {
      const estimate =
        date && item.medication && isTablet(item.medication) ? getMedicationStockEstimate(item, date) : null;
      const forecast = date && estimate?.status === "estimated" ? projectMedicationRestock(item, estimate.remaining, date) : null;
      const daysLeft =
        estimate?.status === "estimated" && estimate.exhausted
          ? 0
          : forecast?.status === "estimated"
            ? forecast.daysLeft
            : Infinity;
      const urgency = medicationStockUrgency(forecast, estimate?.status === "estimated" && estimate.exhausted);
      return { item, estimate, forecast, daysLeft, urgency };
    })
    .sort((a, b) => (a.daysLeft === b.daysLeft ? 0 : a.daysLeft - b.daysLeft));
}
