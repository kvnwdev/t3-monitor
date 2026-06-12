import { relations } from "drizzle-orm";
import { integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name"),
  email: text("email").unique(),
  emailVerified: integer("emailVerified", { mode: "timestamp_ms" }),
  image: text("image")
});

export const accounts = sqliteTable(
  "account",
  {
    userId: text("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("providerAccountId").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state")
  },
  (account) => [primaryKey({ columns: [account.provider, account.providerAccountId] })]
);

export const sessions = sqliteTable("session", {
  sessionToken: text("sessionToken").primaryKey(),
  userId: text("userId")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires: integer("expires", { mode: "timestamp_ms" }).notNull()
});

export const verificationTokens = sqliteTable(
  "verificationToken",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: integer("expires", { mode: "timestamp_ms" }).notNull()
  },
  (token) => [primaryKey({ columns: [token.identifier, token.token] })]
);

export const t3Clients = sqliteTable("t3_clients", {
  id: text("id").primaryKey(),
  remoteEnvironmentId: text("remote_environment_id"),
  label: text("label").notNull(),
  endpoint: text("endpoint").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull()
});

export const t3Credentials = sqliteTable("t3_credentials", {
  clientId: text("client_id")
    .primaryKey()
    .references(() => t3Clients.id, { onDelete: "cascade" }),
  encryptedCredential: text("encrypted_credential").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull()
});

export const watchedProjects = sqliteTable(
  "watched_projects",
  {
    clientId: text("client_id")
      .notNull()
      .references(() => t3Clients.id, { onDelete: "cascade" }),
    projectId: text("project_id").notNull(),
    projectTitle: text("project_title").notNull(),
    groupTitle: text("group_title"),
    createdAt: text("created_at").notNull()
  },
  (watch) => [primaryKey({ columns: [watch.clientId, watch.projectId] })]
);

export const displayPreferences = sqliteTable("display_preferences", {
  id: text("id").primaryKey(),
  density: text("density", { enum: ["comfortable", "compact"] }).notNull(),
  showVcsContext: integer("show_vcs_context", { mode: "boolean" }).notNull(),
  archivedFadeMs: integer("archived_fade_ms").notNull(),
  updatedAt: text("updated_at").notNull()
});

export const accountRelations = relations(accounts, ({ one }) => ({
  user: one(users, { fields: [accounts.userId], references: [users.id] })
}));

export const sessionRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.userId], references: [users.id] })
}));

export const t3ClientEndpointIndex = uniqueIndex("t3_clients_endpoint_idx").on(t3Clients.endpoint);
export const t3ClientRemoteEnvironmentIndex = uniqueIndex("t3_clients_remote_environment_id_idx").on(t3Clients.remoteEnvironmentId);
