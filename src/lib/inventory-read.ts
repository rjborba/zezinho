import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { desc, eq } from "drizzle-orm";
import { items, medicationProjectionCheckpoints, medicationScheduleHistory, stockEntries } from "@/lib/db-schema";
import { entryTime } from "@/lib/entry-dates";
import { summarizeStockEntries } from "@/lib/inventory-stock";
import type { InventoryData, RecordKind, StockEntry } from "@/lib/types";

export function normalizeTimestamp(value: string): string {
  // PostgreSQL can return a space separator and an offset such as +00.
  // Keep fractional seconds intact for the entry editor.
  return value.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00");
}

function groupByItem<Row extends { item_id: string }>(rows: Row[]): Map<string, Row[]> {
  const grouped = new Map<string, Row[]>();
  for (const row of rows) {
    const group = grouped.get(row.item_id);
    if (group) group.push(row);
    else grouped.set(row.item_id, [row]);
  }
  return grouped;
}

export async function readInventory(db: NodePgDatabase, kind?: RecordKind, now = new Date()): Promise<InventoryData> {
  const includesKind = (record: { kind: RecordKind }) => !kind || record.kind === kind;
  // Keep the catalog and its two independent histories on the same snapshot.
  const { itemRows, stockRows, historyRows, checkpointRows, entryRows } = await db.transaction(async (tx) => {
    const itemRows = await tx.select().from(items).orderBy(items.name);
    const stockRows = await tx.select({
      item_id: stockEntries.item_id,
      quantity: stockEntries.quantity,
      remaining_quantity: stockEntries.remaining_quantity,
      created_at: stockEntries.created_at,
      entry_type: stockEntries.entry_type,
    }).from(stockEntries).orderBy(stockEntries.created_at, stockEntries.id);
    const historyRows = await tx.select({
      item_id: medicationScheduleHistory.item_id,
      effective_at: medicationScheduleHistory.effective_at,
      medication: medicationScheduleHistory.medication,
      unit: medicationScheduleHistory.unit,
    }).from(medicationScheduleHistory).orderBy(
      medicationScheduleHistory.item_id,
      medicationScheduleHistory.effective_at,
      medicationScheduleHistory.id,
    );
    const checkpointRows = await tx.select().from(medicationProjectionCheckpoints);
    const entryRows = await tx.select({
      id: stockEntries.id,
      item_id: stockEntries.item_id,
      quantity: stockEntries.quantity,
      remaining_quantity: stockEntries.remaining_quantity,
      created_at: stockEntries.created_at,
      entry_type: stockEntries.entry_type,
      item: { name: items.name, unit: items.unit, kind: items.kind },
    }).from(stockEntries)
      .leftJoin(items, eq(stockEntries.item_id, items.id))
      .where(kind ? eq(items.kind, kind) : undefined)
      .orderBy(desc(stockEntries.created_at), desc(stockEntries.id))
      .limit(20);

    return { itemRows, stockRows, historyRows, checkpointRows, entryRows };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
  const stockByItem = groupByItem(stockRows);
  const historyByItem = groupByItem(historyRows);
  const checkpointsByItem = groupByItem(checkpointRows);
  let nextScheduledEntryAt: string | null = null;
  const allItems = itemRows.filter(includesKind).map((item) => {
    const entries = (stockByItem.get(item.id) ?? []).map((entry) => ({
      ...entry,
      created_at: normalizeTimestamp(entry.created_at),
    }));
    const { nextEntryAt, ...stock } = summarizeStockEntries(entries, now);
    if (nextEntryAt && (!nextScheduledEntryAt || entryTime(nextEntryAt) < entryTime(nextScheduledEntryAt))) {
      nextScheduledEntryAt = nextEntryAt;
    }

    return {
      id: item.id,
      name: item.name,
      unit: item.unit,
      kind: item.kind,
      requiresSpecialControl: item.requires_special_control ?? false,
      medication: item.medication,
      projectionCheckpoints: (checkpointsByItem.get(item.id) ?? []).map((checkpoint) => ({
        effectiveAt: normalizeTimestamp(checkpoint.effective_at),
        quantity: checkpoint.quantity,
        unit: checkpoint.unit,
        stockReferenceAt: checkpoint.stock_reference_at && normalizeTimestamp(checkpoint.stock_reference_at),
        stockReferenceQuantity: checkpoint.stock_reference_quantity,
      })),
      medicationHistory: (historyByItem.get(item.id) ?? []).map((version) => ({
        effectiveAt: normalizeTimestamp(version.effective_at),
        medication: version.medication,
        unit: version.unit,
      })),
      createdAt: normalizeTimestamp(item.created_at),
      ...stock,
      archivedAt: item.archived_at === null ? null : normalizeTimestamp(item.archived_at),
    };
  });

  const active = allItems.filter((item) => item.archivedAt === null);
  const archivedItems = allItems.filter((item) => item.archivedAt !== null);

  const recentEntries = entryRows.flatMap((entry): StockEntry[] => {
    if (!entry.item) return [];

    const createdAt = normalizeTimestamp(entry.created_at);
    return [{
      id: entry.id,
      entryType: entry.entry_type ?? "purchase",
      itemId: entry.item_id,
      itemName: entry.item.name,
      unit: entry.item.unit,
      kind: entry.item.kind,
      quantity: entry.quantity,
      remainingQuantity: entry.remaining_quantity,
      createdAt,
      scheduled: entryTime(createdAt) > now.getTime(),
    }];
  });

  return {
    items: active,
    archivedItems,
    recentEntries,
    nextScheduledEntryAt,
    configured: true,
    error: false,
  };
}
