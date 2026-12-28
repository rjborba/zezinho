import { eq, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { items, stockEntries } from "@/lib/db-schema";
import { formatEntryDateTime } from "@/lib/entry-dates";
import { normalizeTimestamp } from "@/lib/inventory-read";
import * as domain from "@/lib/inventory-writes";
import { check, type Inputs, type Target } from "./contracts";
import { fields, sectionForm } from "./forms";
import { digest, entryOf, targetOf } from "./identity";

type DB = NodePgDatabase;
async function itemById(db: DB, id: string, lock = false) {
  const q = db.select().from(items).where(eq(items.id, id));
  const [row] = await (lock ? q.for("no key update") : q);
  check(row, "Cadastro não encontrado.", "NOT_FOUND");
  const { name, kind, medication, unit, requires_special_control: requiresSpecialControl, archived_at } = row;
  const item = {
    id,
    name,
    kind,
    unit,
    medication,
    requiresSpecialControl,
    archivedAt: archived_at && normalizeTimestamp(archived_at),
  };
  return { ...item, target: targetOf(item) };
}
async function locked(db: DB, target: Target) {
  const item = await itemById(db, target.id, true);
  check(
    item.name === target.name && item.unit === target.unit && item.target.revision === target.revision,
    "Cadastro divergente. Consulte os detalhes novamente.",
    "STALE",
  );
  return item;
}
async function movement(db: DB, id: string, lock = false) {
  const q = db.select().from(stockEntries).where(eq(stockEntries.id, id));
  const [row] = await (lock ? q.for("no key update") : q);
  if (!row) return null;
  const data = {
    id,
    itemId: row.item_id,
    quantity: row.quantity,
    remainingQuantity: row.remaining_quantity,
    entryType: row.entry_type,
    createdAt: normalizeTimestamp(row.created_at),
  };
  return { ...data, entry: entryOf(data) };
}
type HistoryEdit = Inputs["editar_entrada"] | Inputs["excluir_entrada"];
async function currentMovement(db: DB, { target, entry }: HistoryEdit) {
  const e = await movement(db, entry.id, true);
  check(e, "Movimento não encontrado.", "NOT_FOUND");
  check(
    e.itemId === target.id && entry.revision === e.entry.revision,
    "Movimento divergente. Consulte entradas novamente.",
    "STALE",
  );
  const item = await locked(db, target);
  return { e, item };
}
async function save(db: DB, mutation: domain.Mutation, data: FormData) {
  const result = await mutation(db, data);
  check(result.status === "success" && result.id, result.message, "REJECTED");
  return result.id;
}

async function archive(db: DB, target: Target, archive: boolean) {
  const item = await locked(db, target);
  check(!!item.archivedAt !== archive, "O cadastro já está nesse estado.", "STALE");
  return save(db, domain.setItemArchived, fields({ itemId: item.id, shouldArchive: archive }));
}
async function editEntry(db: DB, args: Inputs["editar_entrada"]) {
  const { e, item } = await currentMovement(db, args);
  const { destination, entryDate, quantity, remainingQuantity } = args;
  check(
    destination || entryDate || quantity !== undefined || remainingQuantity !== undefined,
    "Informe os campos a alterar.",
  );
  const dest = destination ? await locked(db, destination) : item;
  check(item.kind === dest.kind, "Use um destino do mesmo tipo.");
  check(
    item.unit === dest.unit ||
      (remainingQuantity !== undefined && (e.entryType === "adjustment" || quantity !== undefined)),
    "Informe as quantidades na unidade de destino.",
  );
  check(remainingQuantity !== undefined || e.remainingQuantity !== null, "Informe o saldo anterior.");
  return save(
    db,
    domain.updateEntry,
    fields({
      entryId: e.id,
      itemId: dest.id,
      kind: item.kind,
      entryType: e.entryType,
      entryDate: entryDate ?? formatEntryDateTime(e.createdAt),
      quantity: quantity ?? e.quantity,
      remainingQuantity: remainingQuantity ?? e.remainingQuantity,
    }),
  );
}

export const writers = {
  cadastrar: (db: DB, args: Inputs["cadastrar"]) => save(db, domain.createItem, fields(args.record)),
  async editar_item(db: DB, { target, name, unit, confirmUnit }: Inputs["editar_item"]) {
    const item = await locked(db, target);
    check(item.kind === "item" && (name || unit), "Informe uma alteração de item geral.");
    check(!unit || unit === item.unit || confirmUnit, "Confirme a troca de unidade sem conversão.");
    return save(
      db,
      domain.updateItem,
      fields({ itemId: item.id, kind: item.kind, name: name ?? item.name, unit: unit ?? item.unit }),
    );
  },
  async editar_medicamento(db: DB, args: Inputs["editar_medicamento"]) {
    return save(db, domain.updateItem, sectionForm(await locked(db, args.target), args));
  },
  async saldo(db: DB, { target, balance }: Inputs["saldo"]) {
    const item = await locked(db, target);
    return save(db, domain.updateStockBalance, fields({ itemId: item.id, unit: item.unit, balance }));
  },
  arquivar: (db: DB, args: Inputs["arquivar"]) => archive(db, args.target, true),
  reativar: (db: DB, args: Inputs["reativar"]) => archive(db, args.target, false),
  async criar_entrada(db: DB, { target, entryDate, movement }: Inputs["criar_entrada"]) {
    const item = await locked(db, target);
    return save(
      db,
      domain.createEntry,
      fields({
        itemId: item.id,
        kind: item.kind,
        entryDate,
        ...movement,
        quantity: movement.entryType === "purchase" ? movement.quantity : 0,
      }),
    );
  },
  editar_entrada: editEntry,
  async excluir_entrada(db: DB, args: Inputs["excluir_entrada"]) {
    const { e } = await currentMovement(db, args);
    return save(db, domain.deleteEntry, fields({ entryId: e.id }));
  },
};
type Write = keyof typeof writers;
async function readback(db: DB, name: Write, id: string, replayed: boolean) {
  if (name === "saldo" || name.endsWith("_entrada")) {
    const row = await movement(db, id);
    if (name === "excluir_entrada") check(!row, "Exclusão não verificada.", "CONFLICT");
    else check(row || replayed, "Gravação não verificada.", "CONFLICT");
    return { id, replayed, movement: row, absent: !row };
  }
  const item = await itemById(db, id);
  if (!replayed && (name === "arquivar" || name === "reativar"))
    check(!!item.archivedAt === (name === "arquivar"), "Estado não verificado.", "CONFLICT");
  return { id, replayed, item };
}

// One principal per database. Lock before checking the receipt, including on concurrent retries.
export async function once<K extends Write>(
  db: DB,
  name: K,
  args: Inputs[K],
  run: (tx: DB, args: Inputs[K]) => Promise<string>,
) {
  const fingerprint = digest([name, args]);
  const key = args.key;
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
    const {
      rows: [prior],
    } = await tx.execute<{ fingerprint: string; result_id: string }>(
      sql`select fingerprint,result_id from zezinho_mcp.receipts where request_id=${key}`,
    );
    if (prior) {
      check(prior.fingerprint === fingerprint, "Chave já utilizada com outros argumentos.", "KEY_CONFLICT");
      return readback(tx, name, prior.result_id, true);
    }
    const id = await run(tx, args);
    const result = await readback(tx, name, id, false);
    await tx.execute(
      sql`insert into zezinho_mcp.receipts(request_id,fingerprint,result_id) values (${key},${fingerprint},${id})`,
    );
    return result;
  });
}
