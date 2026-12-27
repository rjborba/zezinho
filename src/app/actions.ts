"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath, updateTag } from "next/cache";

import type { ActionState } from "@/lib/action-state";
import { parseCatalogForm } from "@/lib/catalog-validation";
import { getDb, isDatabaseConfigured } from "@/lib/db";
import { items, medicationScheduleHistory, stockEntries } from "@/lib/db-schema";
import { isTablet } from "@/lib/medications";
import { entryTimestampForUpdate, formatEntryDateTime, parseEntryDateTime } from "@/lib/entry-dates";
import { allowsFractionalStockBalance, parseCountedStockBalance, parseStockEntryAmounts } from "@/lib/stock-entry-validation";
import { requireAccess } from "@/lib/require-access";
import { isCountUnit } from "@/lib/units";

function isUniqueViolation(error: unknown): boolean {
  const cause = typeof error === "object" && error !== null && "cause" in error
    ? error.cause
    : undefined;
  return [error, cause].some(
    (value) => typeof value === "object" && value !== null && "code" in value && value.code === "23505",
  );
}

function configurationError(): ActionState {
  return {
    status: "error",
    message: "Conecte o PostgreSQL antes de salvar.",
  };
}

function insertCurrentStockAdjustment(
  writer: Pick<ReturnType<typeof getDb>, "insert">,
  itemId: string,
  balance: number,
) {
  return writer.insert(stockEntries).values({
    item_id: itemId,
    entry_type: "adjustment",
    quantity: 0,
    remaining_quantity: balance,
    created_at: sql`clock_timestamp()`,
  });
}

export async function updateStockBalanceAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAccess();
  if (!isDatabaseConfigured()) return configurationError();

  const itemId = String(formData.get("itemId") ?? "");
  if (!itemId) return { status: "error", message: "Item não encontrado." };
  const balance = parseCountedStockBalance(formData.get("balance"));
  if (balance === null) {
    return { status: "error", message: "Informe um saldo igual ou maior que zero, com até 3 casas decimais." };
  }

  let result: ActionState;
  try {
    result = await getDb().transaction(async (tx): Promise<ActionState> => {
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

      await insertCurrentStockAdjustment(tx, itemId, balance);
      return { status: "success", message: "Saldo atualizado." };
    });
  } catch {
    return { status: "error", message: "Não foi possível salvar o saldo. Tente novamente." };
  }

  if (result.status !== "success") return result;

  updateTag("inventory");
  revalidatePath("/");
  revalidatePath("/itens");
  revalidatePath("/medicamentos");
  revalidatePath("/agenda");
  revalidatePath("/entradas");
  return result;
}

export async function createItemAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAccess();
  if (!isDatabaseConfigured()) return configurationError();

  if (formData.has("previousMedication")) return { status: "error", message: "Atualize a página e tente novamente." };
  const parsed = parseCatalogForm(formData);
  if ("error" in parsed) return { status: "error", message: parsed.error };
  const { name } = parsed.data;
  try {
    const initialStock = parsed.initialStock;
    if (initialStock === undefined) {
      await getDb().insert(items).values(parsed.data);
    } else {
      await getDb().transaction(async (tx) => {
        const [item] = await tx.insert(items).values(parsed.data).returning({ id: items.id });
        // The schedule trigger runs after INSERT. now() would predate that snapshot.
        await insertCurrentStockAdjustment(tx, item.id, initialStock);
      });
    }
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { status: "error", message: "Esse nome já está cadastrado." };
    }
    return { status: "error", message: "Não foi possível cadastrar. Tente novamente." };
  }

  revalidatePath("/");
  revalidatePath("/itens");
  revalidatePath("/medicamentos");
  revalidatePath("/agenda");
  revalidatePath("/entradas");
  updateTag("inventory");
  return { status: "success", message: `${name} foi cadastrado.` };
}

export async function updateItemAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAccess();
  if (!isDatabaseConfigured()) return configurationError();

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
    const db = getDb();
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

  updateTag("inventory");
  revalidatePath("/");
  revalidatePath("/itens");
  revalidatePath("/medicamentos");
  revalidatePath("/agenda");
  revalidatePath("/entradas");
  return { status: "success", message: parsed.data.kind === "medicamento" ? "Medicamento atualizado." : "Item atualizado." };
}

export async function createEntryAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAccess();
  if (!isDatabaseConfigured()) return configurationError();

  const itemId = String(formData.get("itemId") ?? "");
  const parsed = parseStockEntryAmounts(formData);
  if ("error" in parsed) return { status: "error", message: parsed.error };
  const { entryType, quantity, remainingQuantity } = parsed.data;
  const createdAt = parseEntryDateTime(formData.get("entryDate"));

  if (!createdAt) {
    return { status: "error", message: "Informe uma data e hora válidas para a entrada." };
  }

  if (!itemId) return { status: "error", message: "Escolha um item ou medicamento." };

  let result: ActionState;
  let databaseErrorMessage = "Item não encontrado.";
  try {
    result = await getDb().transaction(async (tx): Promise<ActionState> => {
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
      await tx.insert(stockEntries).values({
        item_id: itemId,
        entry_type: entryType,
        quantity,
        remaining_quantity: remainingQuantity,
        created_at: reference,
      });

      return {
        status: "success",
        message: entryType === "adjustment" ? `Ajuste de ${item.name} registrado.` : `Entrada de ${item.name} registrada.`,
      };
    });
  } catch {
    return { status: "error", message: databaseErrorMessage };
  }

  if (result.status !== "success") return result;

  revalidatePath("/");
  revalidatePath("/itens");
  revalidatePath("/medicamentos");
  revalidatePath("/agenda");
  revalidatePath("/entradas");
  updateTag("inventory");
  return result;
}

export async function updateEntryAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAccess();
  if (!isDatabaseConfigured()) return configurationError();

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

  let result: ActionState;
  let databaseErrorMessage = "Entrada não encontrada.";
  try {
    result = await getDb().transaction(async (tx): Promise<ActionState> => {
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

      return { status: "success", message: entryType === "adjustment" ? "Ajuste atualizado." : "Entrada atualizada." };
    });
  } catch {
    return { status: "error", message: databaseErrorMessage };
  }

  if (result.status !== "success") return result;

  updateTag("inventory");
  revalidatePath("/");
  revalidatePath("/itens");
  revalidatePath("/medicamentos");
  revalidatePath("/agenda");
  revalidatePath("/entradas");
  return result;
}

export async function deleteEntryAction(formData: FormData): Promise<void> {
  await requireAccess();
  if (!isDatabaseConfigured()) return;

  const entryId = String(formData.get("entryId") ?? "");
  if (!entryId) return;

  try {
    await getDb().delete(stockEntries).where(eq(stockEntries.id, entryId));
  } catch {
    return;
  }

  updateTag("inventory");
  revalidatePath("/");
  revalidatePath("/itens");
  revalidatePath("/medicamentos");
  revalidatePath("/agenda");
  revalidatePath("/entradas");
}

export async function setItemArchivedAction(formData: FormData): Promise<void> {
  await requireAccess();
  if (!isDatabaseConfigured()) return;

  const itemId = String(formData.get("itemId") ?? "");
  const shouldArchive = String(formData.get("shouldArchive")) === "true";

  if (!itemId) return;

  try {
    await getDb()
      .update(items)
      .set({ archived_at: shouldArchive ? new Date().toISOString() : null })
      .where(eq(items.id, itemId));
  } catch {
    return;
  }

  revalidatePath("/");
  revalidatePath("/itens");
  revalidatePath("/medicamentos");
  revalidatePath("/agenda");
  revalidatePath("/entradas");
  updateTag("inventory");
}
