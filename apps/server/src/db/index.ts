import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { bootstrapDatabase } from "./bootstrap";
import * as schema from "./schema";

export type AppDb = ReturnType<typeof createDatabase>["db"];

export function createDatabase(databasePath: string) {
  const sqlite = new Database(databasePath);
  bootstrapDatabase(sqlite);
  const db = drizzle(sqlite, { schema });
  return { db, sqlite };
}

export * from "./schema";
