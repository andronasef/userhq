import { sign } from "node:crypto";
import { betterAuth, type BetterAuthPlugin } from "better-auth";
import { APIError } from "better-auth/api";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { schema, type Db, user as userTable } from "@userhq/db";
import { eq } from "drizzle-orm";
import { SignInProviderSchema } from "@userhq/types";
import type { Env } from "../env.js";
import { INTEGRATION_ACTOR_PREFIX } from "./principal.js";
import {
  AUTH_OUTCOME_COOKIE,
  signAuthOutcome,
} from "../analytics/auth-outcome.js";

export const AUTH: unique symbol = Symbol.for("userhq.auth");

const APPLE_ORIGIN = "https://appleid.apple.com";

/** Apple's client secret is an ES256 JWT signed with the .p8 key. */
function appleClientSecret(
  clientId: string,
  teamId: string,
  keyId: string,
  privateKey: string,
): string {
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const iat = Math.floor(Date.now() / 1000);
  const data = `${encode({ alg: "ES256", kid: keyId })}.${encode({
    iss: teamId,
    sub: clientId,
    aud: APPLE_ORIGIN,
    iat,
    exp: iat + 3600,
  })}`;
  const signature = sign("sha256", Buffer.from(data), {
    key: privateKey,
    dsaEncoding: "ieee-p1363",
  });
  return `${data}.${signature.toString("base64url")}`;
}

function appleProvider(env: Env) {
  const {
    APPLE_CLIENT_ID: clientId,
    APPLE_TEAM_ID: teamId,
    APPLE_KEY_ID: keyId,
    APPLE_PRIVATE_KEY: privateKey,
  } = env;
  if (!clientId || !teamId || !keyId || !privateKey) return undefined;
  return {
    clientId,
    // A getter on purpose: Better Auth reads this on every use, so the secret
    // never expires. Do not spread or clone this object.
    get clientSecret() {
      return appleClientSecret(clientId, teamId, keyId, privateKey);
    },
    mapProfileToUser: (profile: {
      name?: string;
      email_verified: boolean | "true" | "false";
    }) => ({
      // Apple sends the name on the first consent only.
      name: profile.name?.trim() || "Apple user",
      // Same as Discord: an unverified email must not create a row.
      ...(profile.email_verified === true || profile.email_verified === "true"
        ? {}
        : { email: null }),
    }),
  };
}

export function createAuth(
  db: Db,
  env: Env,
  extraPlugins: BetterAuthPlugin[] = [],
) {
  const apple = appleProvider(env);
  return betterAuth({
    baseURL: env.PUBLIC_URL,
    basePath: "/api/auth",
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, { provider: "pg", schema }),
    // Apple posts its callback cross-site; without this Better Auth answers 403
    // whenever the browser attaches any cookie to that POST.
    trustedOrigins: apple ? [APPLE_ORIGIN] : undefined,
    advanced: {
      disableOriginCheck: false,
    },
    user: {
      additionalFields: {
        bannedAt: { type: "date", required: false, input: false },
        deletedAt: { type: "date", required: false, input: false },
        // Stored language (D-16): lets read paths use it without another query.
        locale: { type: "string", required: false, input: false },
      },
    },
    databaseHooks: {
      user: {
        create: {
          after: async (user, ctx) => {
            if (ctx)
              (ctx.context as Record<string, unknown>).userhqCreatedUser =
                user.id;
          },
        },
      },
      session: {
        create: {
          async after(session, ctx) {
            // Actual OAuth session lifecycle, never a /me refresh or guessed account age.
            try {
              const method = SignInProviderSchema.safeParse(
                ctx?.params?.id ?? ctx?.path?.split("/").at(-1),
              );
              if (
                !ctx ||
                !ctx.path?.startsWith("/callback/") ||
                !method.success
              )
                return;
              ctx.setCookie(
                AUTH_OUTCOME_COOKIE,
                signAuthOutcome(
                  {
                    session: session.id,
                    user: session.userId,
                    signup:
                      (ctx.context as Record<string, unknown>)
                        .userhqCreatedUser === session.userId,
                    method: method.data,
                    expires: Date.now() + 300000,
                  },
                  env.BETTER_AUTH_SECRET,
                ),
                {
                  httpOnly: true,
                  secure: env.PUBLIC_URL.startsWith("https:"),
                  sameSite: "lax",
                  path: "/api/v1/me",
                  maxAge: 300,
                },
              );
            } catch {
              /* Auth must not depend on analytics. */
            }
          },
          async before(session) {
            if (session.userId.startsWith(INTEGRATION_ACTOR_PREFIX)) {
              throw APIError.from("FORBIDDEN", {
                code: "integration_cannot_sign_in",
                message: "Integration actors cannot sign in.",
              });
            }
            const [row] = await db
              .select({
                bannedAt: userTable.bannedAt,
                deletedAt: userTable.deletedAt,
              })
              .from(userTable)
              .where(eq(userTable.id, session.userId));
            if (row?.bannedAt || row?.deletedAt) {
              throw APIError.from("FORBIDDEN", {
                code: "account_banned",
                message: "This account can't sign in.",
              });
            }
          },
        },
      },
    },
    socialProviders: {
      google: {
        clientId: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
      },
      github: {
        clientId: env.GITHUB_CLIENT_ID,
        clientSecret: env.GITHUB_CLIENT_SECRET,
      },
      // Better Auth skips providers whose config is undefined.
      discord:
        env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET
          ? {
              clientId: env.DISCORD_CLIENT_ID,
              clientSecret: env.DISCORD_CLIENT_SECRET,
              // An unverified email would still create a user row that then
              // locks out the real owner; no email stops before any write.
              mapProfileToUser: (profile) =>
                profile.verified ? {} : { email: null },
            }
          : undefined,
      apple,
    },
    session: {
      expiresIn: 1_209_600,
      updateAge: 86_400,
    },
    plugins: extraPlugins,
  });
}

export type Auth = ReturnType<typeof createAuth>;
