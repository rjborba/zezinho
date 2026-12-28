import { readInventory } from "@/lib/inventory-read";
import { connection } from "next/server";

import { getDb, isDatabaseConfigured } from "@/lib/db";
import { requireAccess } from "@/lib/require-access";
import type { InventoryData, RecordKind } from "@/lib/types";

const sampleItems: InventoryData["items"] = [
  {
    id: "sample-fralda",
    name: "Fralda",
    unit: "unidade",
    kind: "item",
    requiresSpecialControl: false,
    medication: null,
    total: 32,
    averagePerDay: 4.2,
    hasEntries: true,
    lastRestockedAt: new Date().toISOString(),
    archivedAt: null,
    createdAt: new Date().toISOString(),
  },
  {
    id: "sample-lenco",
    name: "Lenço umedecido",
    unit: "unidade",
    kind: "item",
    requiresSpecialControl: false,
    medication: null,
    total: 8,
    averagePerDay: 1.6,
    hasEntries: true,
    lastRestockedAt: new Date().toISOString(),
    archivedAt: null,
    createdAt: new Date().toISOString(),
  },
  {
    id: "sample-sabonete",
    name: "Sabonete",
    unit: "unidade",
    kind: "item",
    requiresSpecialControl: false,
    medication: null,
    total: 10,
    averagePerDay: null,
    hasEntries: true,
    lastRestockedAt: new Date().toISOString(),
    archivedAt: null,
    createdAt: new Date().toISOString(),
  },
];

const sampleArchivedItems: InventoryData["archivedItems"] = [
  {
    id: "sample-algodao",
    name: "Algodão",
    unit: "unidade",
    kind: "item",
    requiresSpecialControl: false,
    medication: null,
    total: 0,
    averagePerDay: null,
    hasEntries: false,
    lastRestockedAt: null,
    archivedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  },
];

const sampleEntries: InventoryData["recentEntries"] = [
  {
    id: "sample-entry-fralda",
    entryType: "purchase",
    itemId: "sample-fralda",
    itemName: "Fralda",
    unit: "unidade",
    kind: "item",
    quantity: 30,
    remainingQuantity: 2,
    createdAt: new Date().toISOString(),
    scheduled: false,
  },
];

export async function getInventory(kind?: RecordKind): Promise<InventoryData> {
  await connection();
  await requireAccess();

  const includesKind = (record: { kind: RecordKind }) => !kind || record.kind === kind;

  if (!isDatabaseConfigured()) {
    return {
      items: sampleItems.filter(includesKind),
      archivedItems: sampleArchivedItems.filter(includesKind),
      recentEntries: sampleEntries.filter(includesKind),
      nextScheduledEntryAt: null,
      configured: false,
      error: false,
    };
  }

  try {
    return await readInventory(getDb(), kind);
  } catch {
    return {
      items: [],
      archivedItems: [],
      recentEntries: [],
      nextScheduledEntryAt: null,
      configured: true,
      error: true,
    };
  }
}
