import { createPrivateKey } from "node:crypto";
import { z } from "zod";

const emptyToUndefined = (val: unknown) =>
  typeof val === "string" && val.trim() === "" ? undefined : val;

/** Apple only issues P-256 keys; anything else cannot sign the client secret. */
function isApplePrivateKey(pem: string): boolean {
  try {
    return (
      createPrivateKey(pem).asymmetricKeyDetails?.namedCurve === "prime256v1"
    );
  } catch {
    return false;
  }
}

export const EnvSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    PORT: z.coerce.number().default(4000),
    DATABASE_URL: z.string().min(1),
    PUBLIC_URL: z
      .string()
      .url()
      .transform((val) => val.replace(/\/+$/, "")),
    BETTER_AUTH_SECRET: z.string().min(32),
    GOOGLE_CLIENT_ID: z.string().min(1),
    GOOGLE_CLIENT_SECRET: z.string().min(1),
    GITHUB_CLIENT_ID: z.string().min(1),
    GITHUB_CLIENT_SECRET: z.string().min(1),
    // Optional sign-in providers: each group is all-or-nothing (checked below).
    DISCORD_CLIENT_ID: z.preprocess(emptyToUndefined, z.string().optional()),
    DISCORD_CLIENT_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
    // The Services ID, not the App ID.
    APPLE_CLIENT_ID: z.preprocess(emptyToUndefined, z.string().optional()),
    APPLE_TEAM_ID: z.preprocess(emptyToUndefined, z.string().optional()),
    APPLE_KEY_ID: z.preprocess(emptyToUndefined, z.string().optional()),
    // Contents of the .p8 file; one-line values use literal \n.
    APPLE_PRIVATE_KEY: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .transform((v) => v.replaceAll("\\n", "\n"))
        .optional()
    ),
    UPLOAD_DIR: z.string().default("./.data/uploads"),
    PLATFORM_OWNER_EMAIL: z.string().email().transform((s) => s.toLowerCase()),
    SMTP_HOST: z.preprocess(emptyToUndefined, z.string().optional()),
    SMTP_PORT: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().positive().optional()
    ),
    SMTP_USER: z.preprocess(emptyToUndefined, z.string().optional()),
    SMTP_PASS: z.preprocess(emptyToUndefined, z.string().optional()),
    SMTP_FROM: z.preprocess(emptyToUndefined, z.string().email().optional()),
    SMTP_REQUIRE_TLS: z.preprocess(
      emptyToUndefined,
      z
        .union([z.boolean(), z.enum(["true", "false"])])
        .transform((v) => v === true || v === "true")
        .optional()
    ),
    // Comment emails are off unless explicitly enabled (SMTP delivery isn't verified in production yet).
    EMAIL_ENABLED: z.preprocess(
      emptyToUndefined,
      z
        .union([z.boolean(), z.enum(["true", "false"])])
        .transform((v) => v === true || v === "true")
        .default(false)
    ),
    // Master key for provider API keys at rest (AES-256-GCM): base64 of exactly 32 bytes. Optional; AI is "not configured" without it.
    AI_SECRETS_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
    // Local/private AI provider URLs (e.g. Ollama) are blocked unless this is set. Link-local/metadata stay blocked.
    AI_ALLOW_PRIVATE_PROVIDER_URLS: z.preprocess(
      emptyToUndefined,
      z
        .union([z.boolean(), z.enum(["true", "false"])])
        .transform((v) => v === true || v === "true")
        .default(false)
    ),
    VAPID_PUBLIC_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
    VAPID_PRIVATE_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
    VAPID_SUBJECT: z.preprocess(
      emptyToUndefined,
      z.string().default("mailto:notifications@userhq.com")
    ),
  })
  .superRefine((data, ctx) => {
    if (data.SMTP_HOST && !data.SMTP_FROM) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["SMTP_FROM"],
        message: "SMTP_FROM is required when SMTP_HOST is set",
      });
    }
    for (const group of [
      ["DISCORD_CLIENT_ID", "DISCORD_CLIENT_SECRET"],
      ["APPLE_CLIENT_ID", "APPLE_TEAM_ID", "APPLE_KEY_ID", "APPLE_PRIVATE_KEY"],
    ] as const) {
      if (!group.some((key) => data[key])) continue;
      for (const key of group.filter((key) => !data[key])) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: `${key} is required when ${group.join(", ")} are used`,
        });
      }
    }
    // The issue message names the variable, never its value.
    if (
      data.AI_SECRETS_KEY !== undefined &&
      (!/^[A-Za-z0-9+/]+={0,2}$/.test(data.AI_SECRETS_KEY) ||
        Buffer.from(data.AI_SECRETS_KEY, "base64").length !== 32)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["AI_SECRETS_KEY"],
        message: "AI_SECRETS_KEY must be base64 that decodes to exactly 32 bytes",
      });
    }
    if (
      data.APPLE_PRIVATE_KEY !== undefined &&
      !isApplePrivateKey(data.APPLE_PRIVATE_KEY)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["APPLE_PRIVATE_KEY"],
        message: "APPLE_PRIVATE_KEY must be the P-256 private key from the .p8 file",
      });
    }
    // Throwaway keys regenerate on every restart and orphan every subscription.
    if (data.NODE_ENV === "production") {
      for (const key of ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"] as const) {
        if (!data[key]) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [key],
            message: `${key} is required in production`,
          });
        }
      }
    }
  });

export type Env = z.infer<typeof EnvSchema>;

export const ENV: unique symbol = Symbol.for("userhq.env");

export function loadEnv(source?: Record<string, string | undefined>): Env {
  const result = EnvSchema.safeParse(source ?? process.env);
  if (!result.success) {
    const failingKeys = Array.from(
      new Set(result.error.issues.map((issue) => issue.path.join(".")))
    ).filter(Boolean);
    throw new Error(
      `Invalid environment configuration. Failing keys: ${failingKeys.join(", ")}`
    );
  }
  return result.data;
}
