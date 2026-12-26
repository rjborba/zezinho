import "server-only";

import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

let database: NodePgDatabase | undefined;

export function isDatabaseConfigured() {
  return Boolean(process.env.ZEZINHO_DATABASE_URL);
}

export function getDb() {
  if (database) return database;

  const connectionString = process.env.ZEZINHO_DATABASE_URL;
  if (!connectionString) throw new Error("PostgreSQL não configurado.");

  const pool = new Pool({ connectionString, max: 5, connectionTimeoutMillis: 5_000 });
  pool.on("error", () => console.error("O PostgreSQL encerrou uma conexão ociosa."));
  database = drizzle({ client: pool });
  return database;
}
