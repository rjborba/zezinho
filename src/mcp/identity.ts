import { createHash } from "node:crypto";
import type { InventoryItem, StockEntry } from "@/lib/types";

export function digest(data: unknown) {
  return createHash("sha256").update(JSON.stringify(data)).digest("hex");
}
type Identity = Pick<
  InventoryItem,
  "id" | "name" | "kind" | "unit" | "archivedAt" | "medication" | "requiresSpecialControl"
>;
export function targetOf({ id, name, kind, unit, archivedAt, medication, requiresSpecialControl }: Identity) {
  return {
    id,
    name,
    unit,
    revision: digest([id, name, kind, unit, archivedAt, medication, requiresSpecialControl]),
  };
}
export function entryOf({
  id,
  itemId,
  createdAt,
  quantity,
  remainingQuantity,
  entryType,
}: Pick<StockEntry, "id" | "itemId" | "createdAt" | "quantity" | "remainingQuantity" | "entryType">) {
  return { id, revision: digest([id, itemId, createdAt, quantity, remainingQuantity, entryType]) };
}
