import { z } from "zod";

/** Workspace AI provider settings as the browser sees them: the key is only ever a mask. */
export const AiProviderSettingsSchema = z.object({
  configured: z.boolean(),
  baseUrl: z.string().nullable(),
  model: z.string().nullable(),
  apiKeyMask: z.string().nullable(), // "…abcd"
  lastTestedAt: z.iso.datetime().nullable(),
  secretsKeyConfigured: z.boolean(),
});
export type AiProviderSettings = z.infer<typeof AiProviderSettingsSchema>;

export const UpdateAiProviderInputSchema = z
  .object({
    baseUrl: z.url().max(500),
    model: z.string().min(1).max(200),
    apiKey: z.string().min(1).max(500).optional(), // omitted = keep the existing key
  })
  .strict();
export type UpdateAiProviderInput = z.infer<typeof UpdateAiProviderInputSchema>;

export const AI_ERROR_CODES = [
  "ai_not_configured",
  "ai_secrets_key_missing",
  "ai_provider_error",
  "ai_rate_limited",
  "ai_bad_output",
  "provider_auth_failed",
  "provider_rate_limited",
  "provider_unreachable",
  "provider_bad_output",
] as const;
export type AiErrorCode = (typeof AI_ERROR_CODES)[number];

export const AiTestConnectionResultSchema = z.object({
  ok: z.boolean(),
  code: z.enum(AI_ERROR_CODES).nullable(),
  lastTestedAt: z.iso.datetime().nullable(),
});
export type AiTestConnectionResult = z.infer<typeof AiTestConnectionResultSchema>;
