import { sql } from "drizzle-orm";
import { boolean, jsonb, numeric, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import type { MedicationDetails, RecordKind, StockEntryType, StockUnit } from "@/lib/types";

// The SQL migrations own constraints, policies, and triggers. These declarations
// map the existing tables for typed queries.
const itemsFields = () => ({
  name: text("name").notNull(),
  unit: text("unit").$type<StockUnit>().notNull(),
  kind: text("kind").$type<RecordKind>().notNull().default("item"),
  medication: jsonb("medication").$type<MedicationDetails>(),
  requires_special_control: boolean("requires_special_control").notNull().default(false),
});
// Limit INSERT to writable columns. Drizzle also names omitted columns with DEFAULT.
export const newItems = pgTable("items", itemsFields());
export const items = pgTable("items", {
  ...itemsFields(),
  id: uuid("id").defaultRandom().primaryKey(),
  archived_at: timestamp("archived_at", { withTimezone: true, mode: "string" }),
  created_at: timestamp("created_at", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
});

const stockEntriesFields = () => ({
  item_id: uuid("item_id").notNull().references(() => items.id, { onDelete: "restrict" }),
  quantity: numeric("quantity", { precision: 12, scale: 3, mode: "number" }).notNull(),
  remaining_quantity: numeric("remaining_quantity", { precision: 12, scale: 3, mode: "number" }),
  entry_type: text("entry_type").$type<StockEntryType>().notNull().default("purchase"),
  created_at: timestamp("created_at", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
});
// Limit INSERT to writable columns. Drizzle also names omitted columns with DEFAULT.
export const newStockEntries = pgTable("stock_entries", stockEntriesFields());
export const stockEntries = pgTable("stock_entries", {
  ...stockEntriesFields(),
  id: uuid("id").defaultRandom().primaryKey(),
});

export const medicationScheduleHistory = pgTable("medication_schedule_history", {
  id: uuid("id").defaultRandom().primaryKey(),
  item_id: uuid("item_id").notNull().references(() => items.id, { onDelete: "cascade" }),
  effective_at: timestamp("effective_at", { withTimezone: true, mode: "string" }).notNull().default(sql`clock_timestamp()`),
  medication: jsonb("medication").$type<MedicationDetails>(),
  unit: text("unit").$type<StockUnit>().notNull(),
});

export const medicationProjectionCheckpoints = pgTable("medication_projection_checkpoints", {
  item_id: uuid("item_id").notNull().references(() => items.id, { onDelete: "cascade" }),
  effective_at: timestamp("effective_at", { withTimezone: true, mode: "string" }).notNull(),
  quantity: numeric("quantity", { mode: "number" }),
  unit: text("unit").$type<StockUnit>().notNull(),
  stock_reference_at: timestamp("stock_reference_at", { withTimezone: true, mode: "string" }),
  stock_reference_quantity: numeric("stock_reference_quantity", { mode: "number" }),
});
