import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { matchesCatalogSearch } from "@/lib/catalog-search";
import { readInventory } from "@/lib/inventory-read";
import {
  calendarDates,
  calendarGroupTiming,
  calendarNow,
  getMedicationCalendar,
  getNextMedicationGroup,
} from "@/lib/medication-calendar";
import { medicationPrintGroups, medicationPrintRows } from "@/lib/medication-print";
import { medicationRows } from "@/lib/medication-stock";
import { formIntakeUnit, periodStatus } from "@/lib/medications";
import type { InventoryItem } from "@/lib/types";
import { check, type Inputs } from "./contracts";
import { entryOf, targetOf } from "./identity";

function page<T>(rows: T[], { offset = 0, limit = 20 }: { offset?: number; limit?: number }) {
  return {
    total: rows.length,
    nextOffset: offset + limit < rows.length ? offset + limit : null,
    rows: rows.slice(offset, offset + limit),
  };
}

function detail(item: InventoryItem, today: string) {
  const {
    kind,
    medication,
    total,
    hasEntries,
    stockReferenceAt,
    averagePerDay,
    lastRestockedAt,
    scheduledStockAdjustment,
    archivedAt,
    requiresSpecialControl,
  } = item;
  const derived = formIntakeUnit(medication?.productForm ?? "");
  return {
    target: targetOf(item),
    kind,
    archivedAt,
    medication,
    requiresSpecialControl,
    periodStatus: medication && periodStatus(medication.period, today),
    unitMismatch: !!(derived && medication?.intake && derived !== medication.intake.unit),
    referenceBalance: hasEntries ? total : null,
    stockReferenceAt,
    averagePerDay,
    lastRestockedAt,
    scheduledStockAdjustment,
  };
}

function nextDose(group: ReturnType<typeof getNextMedicationGroup>) {
  return (
    group && {
      ...group,
      events: group.events.map(({ name, itemId, requiresSpecialControl }) => ({
        name,
        itemId,
        requiresSpecialControl,
      })),
    }
  );
}
function calendar(
  items: InventoryItem[],
  clock: ReturnType<typeof calendarNow>,
  { date = clock.date, view = "day" }: Inputs["agenda"],
) {
  const next = getNextMedicationGroup(items, clock);
  const { days } = getMedicationCalendar(items, calendarDates(date, view));
  const visible = new Set(
    days.flatMap((day) => [...day.events.map((e) => e.itemId), ...day.unscheduled.map((u) => u.item.id)]),
  );
  return {
    clock,
    next: nextDose(next),
    days: days.map((day) => ({
      date: day.date,
      groups: day.groups.map(({ time, minute, events }) => ({
        time,
        ...calendarGroupTiming(day.date, minute, clock, next),
        events: events.map(({ itemId, name, requiresSpecialControl }) => ({
          itemId,
          name,
          requiresSpecialControl,
        })),
      })),
      unscheduled: day.unscheduled.map(({ item, reason }) => ({ itemId: item.id, name: item.name, reason })),
    })),
    medications: items
      .filter((i) => visible.has(i.id))
      .map(({ id, medication, requiresSpecialControl }) => ({ id, medication, requiresSpecialControl })),
  };
}

function stockRows(items: InventoryItem[], now: Date, today: string) {
  return medicationRows(
    items.filter((i) => i.kind === "medicamento"),
    now,
  ).map(({ item, estimate, forecast, urgency }) => ({
    ...detail(item, today),
    estimate: estimate ?? { status: "manual" },
    forecast,
    urgency,
  }));
}
export async function read(db: NodePgDatabase, input: { showGeneralItems?: boolean }, now: Date) {
  return readInventory(db, input.showGeneralItems === false ? "medicamento" : undefined, now);
}

type Data = Awaited<ReturnType<typeof read>>;
function find(data: Data, id: string) {
  const item = [...data.items, ...data.archivedItems].find((i) => i.id === id);
  check(item, "Cadastro não encontrado.", "NOT_FOUND");
  return item;
}

export const readers = {
  hoje(data: Data, args: Inputs["hoje"], now: Date) {
    const clock = calendarNow(+now);
    const next = nextDose(getNextMedicationGroup(data.items, clock));
    const meds = stockRows(
      data.items.filter((i) => matchesCatalogSearch(i, args.query ?? "")),
      now,
      clock.date,
    );
    const general = data.items.filter((i) => i.kind === "item").map((i) => detail(i, clock.date));
    return {
      clock,
      next: next?.date === clock.date ? next : null,
      nextScheduledEntryAt: data.nextScheduledEntryAt,
      ...page([...meds, ...general], args),
    };
  },
  catalogo(data: Data, args: Inputs["catalogo"], now: Date) {
    const today = calendarNow(+now).date;
    return page(
      (args.archived ? data.archivedItems : data.items)
        .filter((i) => (!args.kind || i.kind === args.kind) && matchesCatalogSearch(i, args.query ?? ""))
        .map((i) => detail(i, today)),
      args,
    );
  },
  detalhes(data: Data, args: Inputs["detalhes"], now: Date) {
    const item = find(data, args.id);
    const clock = calendarNow(+now);
    return {
      ...(stockRows([item], now, clock.date)[0] ?? detail(item, clock.date)),
      day: args.date ? calendar([item], clock, { date: args.date }).days[0] : undefined,
    };
  },
  agenda(data: Data, args: Inputs["agenda"], now: Date) {
    return calendar(data.items, calendarNow(+now), args);
  },
  previsao(data: Data, args: Inputs["previsao"], now: Date) {
    return page(
      stockRows(
        data.items.filter((i) => matchesCatalogSearch(i, args.query ?? "")),
        now,
        calendarNow(+now).date,
      ),
      args,
    );
  },
  impressao(data: Data, args: Inputs["impressao"], now: Date) {
    const rows = medicationPrintRows(data.items);
    return {
      generatedAt: now.toISOString(),
      format: "dados",
      title: "Medicamentos por horário",
      url: "/medicamentos/imprimir",
      count: rows.length,
      ...page(
        medicationPrintGroups(data.items).flatMap((g) =>
          g.rows.map((r) => ({ group: g.time || "Sem horário definido", ...r })),
        ),
        args,
      ),
    };
  },
  entradas(data: Data) {
    return {
      nextScheduledEntryAt: data.nextScheduledEntryAt,
      rows: data.recentEntries.map((e) => ({ ...e, entry: entryOf(e), target: targetOf(find(data, e.itemId)) })),
    };
  },
};
