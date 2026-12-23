import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

export type Db = Database.Database;

export function openDb(file: string): Db {
  if (file !== ":memory:") mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(readFileSync(path.join(process.cwd(), "db/schema.sql"), "utf8"));
  return db;
}

const globalForDb = globalThis as unknown as { expimDb?: Db };

export function getDb(): Db {
  globalForDb.expimDb ??= openDb(path.join(process.cwd(), "data/expim.db"));
  return globalForDb.expimDb;
}
