import GitHub from "@auth/core/providers/github";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { authHandler, getAuthUser, initAuthConfig } from "@hono/auth-js";
import { createMiddleware } from "hono/factory";
import type { Context, MiddlewareHandler } from "hono";
import { isAllowedGithubUsername } from "@codex-monitor/shared";
import type { AppDb } from "../db";
import { accounts, sessions, users, verificationTokens } from "../db";
import type { RuntimeConfig } from "../runtime-config";

export type AppVariables = {
  currentUser?: {
    id?: string;
    name?: string;
    email?: string;
    githubUsername?: string;
  };
};

export function authConfigMiddleware(config: RuntimeConfig, db: AppDb): MiddlewareHandler {
  return initAuthConfig(() => ({
    secret: config.authSecret!,
    trustHost: true,
    basePath: "/auth",
    adapter: DrizzleAdapter(db, {
      usersTable: users,
      accountsTable: accounts,
      sessionsTable: sessions,
      verificationTokensTable: verificationTokens
    }),
    session: { strategy: "database" },
    providers:
      config.githubClientId && config.githubClientSecret
        ? [
            GitHub({
              clientId: config.githubClientId!,
              clientSecret: config.githubClientSecret!
            })
          ]
        : [],
    callbacks: {
      async signIn({ profile }) {
        const login = typeof profile?.login === "string" ? profile.login : undefined;
        return isAllowedGithubUsername(config.allowedUsers, login);
      }
    }
  }));
}

export function authRoutes(): MiddlewareHandler {
  return authHandler();
}

export function requireAuth(config: RuntimeConfig): MiddlewareHandler {
  return createMiddleware(async (c, next) => {
    if (!config.status.ready) {
      return c.json({ error: "setup_required", config: config.status }, 503);
    }

    const testUser = getTestUser(c);
    if (testUser) {
      c.set("currentUser", testUser);
      await next();
      return;
    }

    const authUser = await getAuthUser(c);
    if (!authUser?.session?.user) {
      return c.json({ error: "unauthorized" }, 401);
    }

    c.set("currentUser", {
      id: authUser.user?.id,
      name: authUser.session.user.name ?? undefined,
      email: authUser.session.user.email ?? undefined,
      githubUsername: authUser.session.user.name ?? undefined
    });
    await next();
  });
}

export function requirePageAuth(config: RuntimeConfig): MiddlewareHandler {
  return createMiddleware(async (c, next) => {
    if (!config.status.ready || process.env.NODE_ENV === "test") {
      await next();
      return;
    }

    const authUser = await getAuthUser(c);
    if (!authUser?.session?.user) {
      const callbackUrl = encodeURIComponent(c.req.url);
      return c.redirect(`/auth/signin?callbackUrl=${callbackUrl}`);
    }

    await next();
  });
}

function getTestUser(c: Context): AppVariables["currentUser"] | undefined {
  if (process.env.NODE_ENV !== "test") {
    return undefined;
  }
  const username = c.req.header("x-codex-monitor-test-user");
  if (!username) {
    return undefined;
  }
  return {
    id: `test:${username}`,
    name: username,
    githubUsername: username
  };
}
