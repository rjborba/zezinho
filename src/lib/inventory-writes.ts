import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { and, eq, sql } from "drizzle-orm";

import type { ActionState } from "@/lib/action-state";
import { parseCatalogForm } from "@/lib/catalog-validation";
import { items, medicationScheduleHistory, stockEntries, newItems, newStockEntries } from "@/lib/db-schema";
import { isTablet } from "@/lib/medications";
import { entryTimestampForUpdate, formatEntryDateTime, parseEntryDateTime } from "@/lib/entry-dates";
import { allowsFractionalStockBalance, parseCountedStockBalance, parseStockEntryAmounts } from "@/lib/stock-entry-validation";
import { isCountUnit } from "@/lib/units";

type Result = ActionState & { id?: string };
export type Mutation = (db: NodePgDatabase, data: FormData) => Promise<Result>;

function isUniqueViolation(error: unknown): boolean {
  const cause = typeof error === "object" && error !== null && "cause" in error
    ? error.cause
    : undefined;
  return [error, cause].some(
    (value) => typeof value === "object" && value !== null && "code" in value && value.code === "23505",
  );
}

function insertCurrentStockAdjustment(
  writer: Pick<NodePgDatabase, "insert">,
  itemId: string,
  balance: number,
) {
  return writer.insert(newStockEntries).values({
    item_id: itemId,
    entry_type: "adjustment",
    quantity: 0,
    remaining_quantity: balance,
    created_at: sql`clock_timestamp()`,
  }).returning({ id: sql<string>`id` });
}

export async function updateStockBalance(
  db: NodePgDatabase,
  formData: FormData,
): Promise<Result> {
  const itemId = String(formData.get("itemId") ?? "");
  if (!itemId) return { status: "error", message: "Item não encontrado." };
  const balance = parseCountedStockBalance(formData.get("balance"));
  if (balance === null) {
    return { status: "error", message: "Informe um saldo igual ou maior que zero, com até 3 casas decimais." };
  }

  try {
    return await db.transaction(async (tx): Promise<Result> => {
      // Serialize with regimen changes and other counts before taking the reference time.
      const [item] = await tx
        .select({ unit: items.unit, kind: items.kind, medication: items.medication, archived_at: items.archived_at })
        .from(items)
        .where(eq(items.id, itemId))
        .for("no key update");

      if (!item) return { status: "error", message: "Item não encontrado." };
      if (item.archived_at) return { status: "error", message: "Desarquive o cadastro antes de informar o saldo." };
      if (item.unit !== formData.get("unit")) {
        return { status: "error", message: "A unidade do saldo mudou. Atualize a página e confira a contagem." };
      }
      if (!allowsFractionalStockBalance(item) && !Number.isInteger(balance)) {
        return { status: "error", message: "Use números inteiros para unidades ou gotas." };
      }

      const [entry] = await insertCurrentStockAdjustment(tx, itemId, balance);
      return { status: "success", id: entry.id, message: "Saldo atualizado." };
    });
  } catch {
    return { status: "error", message: "Não foi possível salvar o saldo. Tente novamente." };
  }
}

export async function createItem(
  db: NodePgDatabase,
  formData: FormData,
): Promise<Result> {
  if (formData.has("previousMedication")) return { status: "error", message: "Atualize a página e tente novamente." };
  const parsed = parseCatalogForm(formData);
  if ("error" in parsed) return { status: "error", message: parsed.error };
  const { name } = parsed.data;
  try {
    const item = await db.transaction(async (tx) => {
      const [created] = await tx.insert(newItems).values(parsed.data).returning({ id: sql<string>`id` });
      if (parsed.initialStock !== undefined) {
        // now() would predate the schedule trigger.
        await insertCurrentStockAdjustment(tx, created.id, parsed.initialStock);
      }
      return created;
    });
    return { status: "success", id: item.id, message: `${name} foi cadastrado.` };
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { status: "error", message: "Esse nome já está cadastrado." };
    }
    return { status: "error", message: "Não foi possível cadastrar. Tente novamente." };
  }
}

export async function updateItem(
  db: NodePgDatabase,
  formData: FormData,
): Promise<Result> {
  const itemId = String(formData.get("itemId") ?? "");

  if (!itemId) {
    return { status: "error", message: "Item não encontrado." };
  }

  if (formData.get("kind") === "medicamento" && !formData.get("previousMedication")) {
    return { status: "error", message: "Atualize a página antes de editar o medicamento." };
  }
  const preserveMissingTimes = formData.get("preserveMissingTimes") === "true";
  const parsed = parseCatalogForm(formData, { preserveMissingTimes });
  if ("error" in parsed) return { status: "error", message: parsed.error };

  try {
    // Reject stale section saves instead of overwriting another edit or
    // clearing a mapping that has since been confirmed.
    const previous = formData.get("previousMedication");

    const update = (writer: Pick<typeof db, "update">) => writer
      .update(items)
      .set(parsed.data)
      .where(and(
        eq(items.id, itemId),
        eq(items.kind, parsed.data.kind),
        previous ? sql`${items.medication} = ${String(previous)}::jsonb and ${items.unit} = ${String(formData.get("previousUnit"))}` : undefined,
        preserveMissingTimes ? sql`${items.medication}->'posology' = ${JSON.stringify(parsed.data.medication?.posology)}::jsonb` : undefined,
      ))
      .returning({ id: items.id });
    const [updated] = parsed.data.kind !== "medicamento"
      ? await update(db)
      : await db.transaction(async (tx) => {
        // Acquire the write lock before the statement that sets the effective time.
        await tx.select({ id: items.id }).from(items).where(eq(items.id, itemId)).for("no key update");
        return update(tx);
      });
    if (!updated) return { status: "error", message: previous ? "Cadastro alterado. Atualize a página e tente novamente." : "Item não encontrado." };
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { status: "error", message: "Esse nome já está cadastrado." };
    }
    return { status: "error", message: "Não foi possível salvar a alteração." };
  }

  return { status: "success", id: itemId, message: parsed.data.kind === "medicamento" ? "Medicamento atualizado." : "Item atualizado." };
}

export async function createEntry(
  db: NodePgDatabase,
  formData: FormData,
): Promise<Result> {
  const itemId = String(formData.get("itemId") ?? "");
  const parsed = parseStockEntryAmounts(formData);
  if ("error" in parsed) return { status: "error", message: parsed.error };
  const { entryType, quantity, remainingQuantity } = parsed.data;
  const createdAt = parseEntryDateTime(formData.get("entryDate"));

  if (!createdAt) {
    return { status: "error", message: "Informe uma data e hora válidas para a entrada." };
  }

  if (!itemId) return { status: "error", message: "Escolha um item ou medicamento." };

  let databaseErrorMessage = "Item não encontrado.";
  try {
    return await db.transaction(async (tx): Promise<Result> => {
      const [item] = await tx
        .select({
          name: items.name, unit: items.unit, kind: items.kind, archived_at: items.archived_at,
          medication: items.medication, createdAt: items.created_at,
          firstSchedule: sql<string | null>`(
            select min(h.effective_at)::text from ${medicationScheduleHistory} h
            where h.item_id = ${itemId}
          )`,
        })
        .from(items)
        .where(eq(items.id, itemId))
        .for("share");

      if (!item) {
        return { status: "error", message: "Item não encontrado." };
      }

      if (item.archived_at) {
        return { status: "error", message: "Desarquive o item antes de dar entrada." };
      }

      if (item.kind !== String(formData.get("kind") ?? "item")) {
        return { status: "error", message: "Escolha uma opção do tipo selecionado." };
      }

      if (
        isCountUnit(item.unit) &&
        (!Number.isInteger(quantity) || !Number.isInteger(remainingQuantity))
      ) {
        return { status: "error", message: "Use números inteiros para unidades ou gotas." };
      }

      databaseErrorMessage = "Não foi possível registrar. Tente novamente.";
      // datetime-local only carries minutes. A balance in the tablet's
      // creation minute must include the initial schedule trigger's precision.
      const minute = formData.get("entryDate");
      const reference = item.kind === "medicamento" && item.medication && isTablet(item.medication)
        && item.firstSchedule && formatEntryDateTime(item.createdAt) === minute
        && formatEntryDateTime(item.firstSchedule) === minute ? item.firstSchedule : createdAt;
      const [entry] = await tx.insert(newStockEntries).values({
        item_id: itemId,
        entry_type: entryType,
        quantity,
        remaining_quantity: remainingQuantity,
        created_at: reference,
      }).returning({ id: sql<string>`id` });

      return {
        status: "success", id: entry.id,
        message: entryType === "adjustment" ? `Ajuste de ${item.name} registrado.` : `Entrada de ${item.name} registrada.`,
      };
    });
  } catch {
    return { status: "error", message: databaseErrorMessage };
  }
}

export async function updateEntry(
  db: NodePgDatabase,
  formData: FormData,
): Promise<Result> {
  const entryId = String(formData.get("entryId") ?? "");
  const itemId = String(formData.get("itemId") ?? "");
  const parsed = parseStockEntryAmounts(formData);
  if ("error" in parsed) return { status: "error", message: parsed.error };
  const { entryType, quantity, remainingQuantity } = parsed.data;
  const entryDate = String(formData.get("entryDate") ?? "");

  if (!parseEntryDateTime(entryDate)) {
    return { status: "error", message: "Informe uma data e hora válidas para a entrada." };
  }

  if (!entryId || !itemId) return { status: "error", message: "Movimentação ou item não encontrado." };

  let databaseErrorMessage = "Entrada não encontrada.";
  try {
    return await db.transaction(async (tx): Promise<Result> => {
      const [entry] = await tx
        .select({ created_at: stockEntries.created_at, entry_type: stockEntries.entry_type })
        .from(stockEntries)
        .where(eq(stockEntries.id, entryId))
        .for("no key update");

      if (!entry) {
        return { status: "error", message: "Entrada não encontrada." };
      }

      if ((entry.entry_type ?? "purchase") !== entryType) {
        return { status: "error", message: "Não é possível converter uma compra em ajuste ou um ajuste em compra." };
      }

      databaseErrorMessage = "Item não encontrado.";
      const [item] = await tx
        .select({ unit: items.unit, kind: items.kind, medication: items.medication })
        .from(items)
        .where(eq(items.id, itemId))
        .for("share");

      if (!item) {
        return { status: "error", message: "Item não encontrado." };
      }

      if (item.kind !== String(formData.get("kind") ?? "item")) {
        return { status: "error", message: "Escolha uma opção do tipo selecionado." };
      }

      const tabletAdjustment = entryType === "adjustment" && item.kind === "medicamento" && item.unit === "unidade"
        && item.medication && isTablet(item.medication);
      if (tabletAdjustment && parseCountedStockBalance(formData.get("remainingQuantity")) === null) {
        return { status: "error", message: "Informe um saldo igual ou maior que zero, com até 3 casas decimais." };
      }
      if (isCountUnit(item.unit) && !tabletAdjustment && (!Number.isInteger(quantity) || !Number.isInteger(remainingQuantity))) {
        return { status: "error", message: "Use números inteiros para unidades ou gotas." };
      }

      databaseErrorMessage = "Não foi possível salvar a alteração.";
      const [updated] = await tx
        .update(stockEntries)
        .set({
          item_id: itemId,
          quantity,
          remaining_quantity: remainingQuantity,
          // Keep the original fractional seconds when the submitted minute matches.
          created_at: entryTimestampForUpdate(entryDate, entry.created_at) ?? entry.created_at,
        })
        .where(eq(stockEntries.id, entryId))
        .returning({ id: stockEntries.id });

      if (!updated) return { status: "error", message: "Entrada não encontrada." };

      return { status: "success", id: entryId, message: entryType === "adjustment" ? "Ajuste atualizado." : "Entrada atualizada." };
    });
  } catch {
    return { status: "error", message: databaseErrorMessage };
  }
}

export const deleteEntry: Mutation = async (db, formData) => {
  const id = String(formData.get("entryId") ?? "");
  if (id) {
    try {
      const [deleted] = await db.delete(stockEntries).where(eq(stockEntries.id, id)).returning({ id: stockEntries.id });
      if (deleted) return { status: "success", id, message: "Movimento excluído." };
    } catch {
      return { status: "error", message: "Falha ao excluir movimento." };
    }
  }
  return { status: "error", message: "Entrada não encontrada." };
};

export const setItemArchived: Mutation = async (db, formData) => {
  const id = String(formData.get("itemId") ?? "");
  const archive = formData.get("shouldArchive") === "true";
  if (id) {
    try {
      const [updated] = await db.update(items)
        .set({ archived_at: archive ? new Date().toISOString() : null })
        .where(eq(items.id, id)).returning({ id: items.id });
      if (updated) return { status: "success", id, message: "Cadastro atualizado." };
    } catch {
      return { status: "error", message: "Falha ao alterar arquivamento." };
    }
  }
  return { status: "error", message: "Item não encontrado." };
};
