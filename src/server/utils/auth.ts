import { timingSafeEqual } from "node:crypto";

import { apiKey } from "@better-auth/api-key";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { admin, username } from "better-auth/plugins";

import { db } from "../database";

import type { H3Event } from "h3";

/**
 * Accounts migrated from the pre-Better Auth schema carry unsalted SHA-256
 * hashes. They are accepted once and re-hashed with argon2id on sign-in.
 */
export const LEGACY_PASSWORD_PREFIX = "legacy-sha256$";

function sha256Hex(value: string): string {
  return new Bun.CryptoHasher("sha256").update(value).digest("hex");
}

function verifyLegacyPassword(hash: string, password: string): boolean {
  const expected = Buffer.from(hash.slice(LEGACY_PASSWORD_PREFIX.length));
  const actual = Buffer.from(sha256Hex(password));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export async function usersExist(): Promise<boolean> {
  const row = await db
    .selectFrom("user")
    .select("id")
    .limit(1)
    .executeTakeFirst();
  return row !== undefined;
}

export const auth = betterAuth({
  appName: "Shakespeare",
  database: { db, type: "postgres" },
  telemetry: { enabled: false },

  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 256,
    password: {
      // Native argon2id instead of the pure-JS scrypt default
      hash: password => Bun.password.hash(password),
      verify: async ({ hash, password }) =>
        hash.startsWith(LEGACY_PASSWORD_PREFIX)
          ? verifyLegacyPassword(hash, password)
          : Bun.password.verify(password, hash),
    },
  },

  session: {
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
  },

  rateLimit: {
    // Also enforced in development so the behaviour can be tested
    enabled: true,
    customRules: {
      "/sign-in/username": { window: 60, max: 10 },
      "/sign-up/email": { window: 60, max: 5 },
    },
  },

  plugins: [
    username({
      minUsernameLength: 3,
      maxUsernameLength: 20,
      // Usernames are lowercased after validation
      usernameValidator: value => /^[a-zA-Z0-9_]+$/.test(value),
      displayUsername: false,
    }),
    admin(),
    apiKey({
      // ShareX sends the key verbatim in the Authorization header
      apiKeyHeaders: "authorization",
      defaultPrefix: "shk_",
      rateLimit: {
        enabled: true,
        timeWindow: 60_000,
        maxRequests: 120,
      },
    }),
  ],

  hooks: {
    before: createAuthMiddleware(async ctx => {
      // Public registration only bootstraps the first (admin) account;
      // afterwards accounts are created from the dashboard.
      if (ctx.path === "/sign-up/email" && (await usersExist())) {
        throw new APIError("FORBIDDEN", {
          message:
            "Registration is closed. Ask an administrator to create an account for you.",
        });
      }
    }),
    after: createAuthMiddleware(async ctx => {
      if (ctx.path !== "/sign-in/username" || !ctx.context.newSession) return;

      // Upgrade legacy password hashes now that the plaintext is known
      const userId = ctx.context.newSession.user.id;
      const password = (ctx.body as { password?: string } | undefined)
        ?.password;
      if (!password) return;

      const legacy = await db
        .selectFrom("account")
        .select("id")
        .where("userId", "=", userId)
        .where("providerId", "=", "credential")
        .where("password", "like", `${LEGACY_PASSWORD_PREFIX}%`)
        .executeTakeFirst();
      if (!legacy) return;

      await db
        .updateTable("account")
        .set({
          password: await Bun.password.hash(password),
          updatedAt: new Date(),
        })
        .where("id", "=", legacy.id)
        .execute();
    }),
  },

  databaseHooks: {
    user: {
      create: {
        before: async user => {
          if (await usersExist()) return;
          return { data: { ...user, role: "admin" } };
        },
      },
      delete: {
        before: async user => {
          // Rows cascade with the user, stored objects have to be removed here
          const uploads = await db
            .selectFrom("upload")
            .select("key")
            .where("author_id", "=", user.id)
            .execute();
          await deleteObjects(uploads.map(upload => upload.key));

          const unfinished = await db
            .selectFrom("upload_session")
            .selectAll()
            .where("author_id", "=", user.id)
            .execute();
          for (const session of unfinished) await abortUpload(session);
        },
      },
    },
  },
});

export type AuthSession = typeof auth.$Infer.Session;
export type AuthUser = AuthSession["user"];

export async function getAuthSession(
  event: H3Event,
): Promise<AuthSession | null> {
  return auth.api.getSession({ headers: event.headers });
}

/** Resolves the signed-in user or responds with 401. */
export async function requireUser(event: H3Event): Promise<AuthUser> {
  const session = await getAuthSession(event);

  if (!session)
    throw createError({
      statusCode: 401,
      statusMessage: "Unauthorized",
      message: "You need to sign in first.",
    });

  return session.user;
}

/**
 * Resolves the uploader from a ShareX API key (`Authorization` header),
 * falling back to the browser session.
 */
export async function requireUploader(event: H3Event): Promise<string> {
  const key = getRequestHeader(event, "authorization")
    ?.replace(/^Bearer\s+/i, "")
    .trim();

  if (!key) return (await requireUser(event)).id;

  const result = await auth.api.verifyApiKey({ body: { key } });

  if (!result.valid || !result.key) {
    const rateLimited = result.error?.code === "RATE_LIMITED";
    throw createError({
      statusCode: rateLimited ? 429 : 401,
      statusMessage: rateLimited ? "Too Many Requests" : "Unauthorized",
      message: rateLimited
        ? "API key rate limit exceeded."
        : "Invalid API key.",
    });
  }

  return result.key.referenceId;
}

export function isAdmin(user: Pick<AuthUser, "role">): boolean {
  return user.role === "admin";
}
