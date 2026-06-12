import type Database from "better-sqlite3";

export function bootstrapDatabase(sqlite: Database.Database): void {
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS "user" (
      "id" TEXT PRIMARY KEY NOT NULL,
      "name" TEXT,
      "email" TEXT UNIQUE,
      "emailVerified" INTEGER,
      "image" TEXT
    );

    CREATE TABLE IF NOT EXISTS "account" (
      "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
      "type" TEXT NOT NULL,
      "provider" TEXT NOT NULL,
      "providerAccountId" TEXT NOT NULL,
      "refresh_token" TEXT,
      "access_token" TEXT,
      "expires_at" INTEGER,
      "token_type" TEXT,
      "scope" TEXT,
      "id_token" TEXT,
      "session_state" TEXT,
      PRIMARY KEY ("provider", "providerAccountId")
    );

    CREATE TABLE IF NOT EXISTS "session" (
      "sessionToken" TEXT PRIMARY KEY NOT NULL,
      "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
      "expires" INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS "verificationToken" (
      "identifier" TEXT NOT NULL,
      "token" TEXT NOT NULL,
      "expires" INTEGER NOT NULL,
      PRIMARY KEY ("identifier", "token")
    );

    CREATE TABLE IF NOT EXISTS "t3_clients" (
      "id" TEXT PRIMARY KEY NOT NULL,
      "remote_environment_id" TEXT,
      "label" TEXT NOT NULL,
      "endpoint" TEXT NOT NULL UNIQUE,
      "created_at" TEXT NOT NULL,
      "updated_at" TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS "t3_credentials" (
      "client_id" TEXT PRIMARY KEY NOT NULL REFERENCES "t3_clients"("id") ON DELETE CASCADE,
      "encrypted_credential" TEXT NOT NULL,
      "created_at" TEXT NOT NULL,
      "updated_at" TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS "watched_projects" (
      "client_id" TEXT NOT NULL REFERENCES "t3_clients"("id") ON DELETE CASCADE,
      "project_id" TEXT NOT NULL,
      "project_title" TEXT NOT NULL,
      "group_title" TEXT,
      "created_at" TEXT NOT NULL,
      PRIMARY KEY ("client_id", "project_id")
    );

    CREATE TABLE IF NOT EXISTS "display_preferences" (
      "id" TEXT PRIMARY KEY NOT NULL,
      "density" TEXT NOT NULL,
      "show_vcs_context" INTEGER NOT NULL,
      "archived_fade_ms" INTEGER NOT NULL,
      "updated_at" TEXT NOT NULL
    );
  `);

  const t3ClientColumns = sqlite.prepare(`PRAGMA table_info("t3_clients")`).all() as Array<{ name: string }>;
  if (!t3ClientColumns.some((column) => column.name === "remote_environment_id")) {
    sqlite.exec(`ALTER TABLE "t3_clients" ADD COLUMN "remote_environment_id" TEXT`);
  }

  const watchedProjectColumns = sqlite.prepare(`PRAGMA table_info("watched_projects")`).all() as Array<{ name: string }>;
  if (!watchedProjectColumns.some((column) => column.name === "group_title")) {
    sqlite.exec(`ALTER TABLE "watched_projects" ADD COLUMN "group_title" TEXT`);
  }

  sqlite.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS "t3_clients_remote_environment_id_idx"
    ON "t3_clients"("remote_environment_id")
    WHERE "remote_environment_id" IS NOT NULL;
  `);
}
