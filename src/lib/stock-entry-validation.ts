import { isTablet, validAmount } from "@/lib/medications";
import type { InventoryItem, StockEntryType } from "@/lib/types";
import { isCountUnit } from "@/lib/units";

export function allowsFractionalStockBalance(item: Pick<InventoryItem, "kind" | "unit" | "medication">) {
  return !isCountUnit(item.unit) || (item.unit === "unidade" && item.kind === "medicamento"
    && !!item.medication && isTablet(item.medication));
}

function parseStockBalance(value: FormDataEntryValue | null) {
  const text = String(value ?? "").trim().replace(",", ".");
  const balance = Number(text);
  return text && Number.isFinite(balance) && balance >= 0 ? balance : null;
}

export function parseCountedStockBalance(value: FormDataEntryValue | null) {
  if (typeof value !== "string" || !/^(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(value.trim())) return null;
  const balance = parseStockBalance(value);
  return balance === 0 || (balance !== null && validAmount(balance)) ? balance : null;
}

export function parseStockEntryAmounts(form: FormData): { error: string } | { data: { entryType: StockEntryType; quantity: number; remainingQuantity: number } } {
  const entryType = String(form.get("entryType") ?? "purchase");
  if (entryType !== "purchase" && entryType !== "adjustment") return { error: "Tipo de movimentação inválido." };
  const quantityText = String(form.get("quantity") ?? "").trim().replace(",", ".");
  const quantity = Number(quantityText);
  const remainingQuantity = parseStockBalance(form.get("remainingQuantity"));
  if (!quantityText || !Number.isFinite(quantity) || (entryType === "adjustment" ? quantity !== 0 : quantity <= 0)) {
    return { error: entryType === "adjustment" ? "O ajuste define o saldo, sem quantidade comprada." : "Informe uma quantidade comprada maior que zero." };
  }
  if (remainingQuantity === null) {
    return { error: entryType === "adjustment" ? "Informe um saldo igual ou maior que zero." : "Informe quanto ainda restava antes da compra." };
  }
  return { data: { entryType: entryType as StockEntryType, quantity, remainingQuantity } };
}
