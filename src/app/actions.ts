"use server";

import { revalidatePath, updateTag } from "next/cache";

import type { ActionState } from "@/lib/action-state";
import { getDb, isDatabaseConfigured } from "@/lib/db";
import { requireAccess } from "@/lib/require-access";

import {
  updateStockBalance,
  createItem,
  updateItem,
  createEntry,
  updateEntry,
  deleteEntry,
  setItemArchived,
  type Mutation,
} from "@/lib/inventory-writes";

function revalidateInventory() {
  updateTag("inventory");
  revalidatePath("/");
  revalidatePath("/itens");
  revalidatePath("/medicamentos/imprimir");
  revalidatePath("/agenda");
  revalidatePath("/entradas");
}

async function save(mutate: Mutation, data: FormData): Promise<ActionState> {
  await requireAccess();
  if (!isDatabaseConfigured()) return { status: "error", message: "Conecte o PostgreSQL antes de salvar." };
  const { status, message } = await mutate(getDb(), data);
  if (status === "success") revalidateInventory();
  return { status, message };
}

export async function updateStockBalanceAction(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return save(updateStockBalance, formData);
}

export async function createItemAction(_previousState: ActionState, formData: FormData): Promise<ActionState> {
  return save(createItem, formData);
}

export async function updateItemAction(_previousState: ActionState, formData: FormData): Promise<ActionState> {
  return save(updateItem, formData);
}

export async function createEntryAction(_previousState: ActionState, formData: FormData): Promise<ActionState> {
  return save(createEntry, formData);
}

export async function updateEntryAction(_previousState: ActionState, formData: FormData): Promise<ActionState> {
  return save(updateEntry, formData);
}

export async function deleteEntryAction(formData: FormData): Promise<void> {
  await save(deleteEntry, formData);
}

export async function setItemArchivedAction(formData: FormData): Promise<void> {
  await save(setItemArchived, formData);
}
