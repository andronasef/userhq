import { z } from "zod";
import { CHANGELOG_TITLE_MAX, ChangelogTranslationSchema } from "./changelog.js";
import { COMMENT_BODY_MAX } from "./feedback.js";
import { FAQ_QUESTION_MAX, FaqTranslationSchema } from "./faq.js";
import { SupportedLocaleSchema } from "./i18n.js";
import { RichTextDocSchema } from "./rich-text.js";
import { ROADMAP_DESC_MAX, ROADMAP_TITLE_MAX, RoadmapTranslationSchema } from "./roadmap.js";

/** A workspace keeps at most this many providers: one primary and its backups, tried in order. */
export const AI_MAX_PROVIDERS = 3;

/** One saved provider as the browser sees it: the key is only ever a mask. */
export const AiProviderEntrySchema = z.object({
  id: z.uuid(),
  baseUrl: z.string(),
  model: z.string(),
  apiKeyMask: z.string(), // "…abcd"
  lastTestedAt: z.iso.datetime().nullable(),
});
export type AiProviderEntry = z.infer<typeof AiProviderEntrySchema>;

/** Workspace AI provider settings; providers[0] is the primary. */
export const AiProviderSettingsSchema = z.object({
  configured: z.boolean(),
  secretsKeyConfigured: z.boolean(),
  providers: z.array(AiProviderEntrySchema).max(AI_MAX_PROVIDERS),
});
export type AiProviderSettings = z.infer<typeof AiProviderSettingsSchema>;

export const MoveAiProviderInputSchema = z.object({ direction: z.enum(["up", "down"]) }).strict();
export type MoveAiProviderInput = z.infer<typeof MoveAiProviderInputSchema>;

export const UpdateAiProviderInputSchema = z
  .object({
    baseUrl: z.url().max(500),
    model: z.string().min(1).max(200),
    apiKey: z.string().trim().min(1).max(500).optional(), // omitted = keep the existing key
  })
  .strict();
export type UpdateAiProviderInput = z.infer<typeof UpdateAiProviderInputSchema>;

export const AI_ERROR_CODES = [
  "ai_not_configured",
  "ai_secrets_key_missing",
  "ai_secrets_key_invalid",
  "ai_provider_error",
  "ai_rate_limited",
  "ai_bad_output",
  "provider_auth_failed",
  "provider_rate_limited",
  "provider_unreachable",
  "provider_model_not_found",
  "provider_bad_output",
] as const;
export type AiErrorCode = (typeof AI_ERROR_CODES)[number];

export const AiTestConnectionResultSchema = z.object({
  ok: z.boolean(),
  code: z.enum(AI_ERROR_CODES).nullable(),
  lastTestedAt: z.iso.datetime().nullable(),
});
export type AiTestConnectionResult = z.infer<typeof AiTestConnectionResultSchema>;

/** Manual translation sweep: how many rows were queued, counts only. */
export const AiSweepResultSchema = z.object({
  comments: z.number().int().nonnegative(),
  posts: z.number().int().nonnegative(),
});
export type AiSweepResult = z.infer<typeof AiSweepResultSchema>;

/** Write with AI (D-13): notes in, a draft reply out. The API never creates the comment (D-14). */
export const AI_REPLY_NOTES_MAX = 4000;
export const AiReplyInputSchema = z
  .object({
    postNumber: z.number().int().positive(),
    parentCommentId: z.uuid().optional(),
    notes: z.string().trim().min(1).max(AI_REPLY_NOTES_MAX),
  })
  .strict();
export type AiReplyInput = z.infer<typeof AiReplyInputSchema>;

export const AiReplyResultSchema = z.object({
  body: z.string().max(COMMENT_BODY_MAX),
  locale: z.string(),
});
export type AiReplyResult = z.infer<typeof AiReplyResultSchema>;

/**
 * Translate with AI (D-15): the client sends only the entry's visible text. Every member is strict, and the
 * roadmap member carries only the two public fields, so an id, internal title, notes or assignee cannot be
 * sent, let alone reach the provider.
 */
const entryLocales = { sourceLocale: SupportedLocaleSchema, targetLocale: SupportedLocaleSchema };
export const AiEntryTranslateInputSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("changelog"),
      ...entryLocales,
      fields: z
        .object({
          title: z.string().min(1).max(CHANGELOG_TITLE_MAX),
          summary: z.string().max(500).nullable().optional(),
          content: RichTextDocSchema.nullable().optional(),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("faq"),
      ...entryLocales,
      fields: z.object({ question: z.string().min(1).max(FAQ_QUESTION_MAX), answer: RichTextDocSchema }).strict(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("roadmap"),
      ...entryLocales,
      fields: z
        .object({
          publicTitle: z.string().max(ROADMAP_TITLE_MAX).nullable().optional(),
          publicDescription: z.string().max(ROADMAP_DESC_MAX).nullable().optional(),
        })
        .strict(),
    })
    .strict(),
]);
export type AiEntryTranslateInput = z.infer<typeof AiEntryTranslateInputSchema>;

export const AiEntryTranslateResultSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("changelog"), locale: SupportedLocaleSchema, fields: ChangelogTranslationSchema }),
  z.object({ kind: z.literal("faq"), locale: SupportedLocaleSchema, fields: FaqTranslationSchema }),
  z.object({ kind: z.literal("roadmap"), locale: SupportedLocaleSchema, fields: RoadmapTranslationSchema }),
]);
export type AiEntryTranslateResult = z.infer<typeof AiEntryTranslateResultSchema>;

/** What the provider returns for an entry: one translated string per string sent, same count and order. */
export const EntryTextsResultSchema = z.object({ texts: z.array(z.string()) });
export type EntryTextsResult = z.infer<typeof EntryTextsResultSchema>;

/** Usage dashboard (Settings → AI): one event per AI operation; no content, only outcome, tokens and timing. */
export const AI_USAGE_FEATURES = ["translate_post", "translate_comment", "reply", "translate_entry", "test"] as const;
export type AiUsageFeature = (typeof AI_USAGE_FEATURES)[number];
export const AI_USAGE_DAYS = 30;

const usageCounts = {
  requests: z.number().int(),
  failed: z.number().int(),
  promptTokens: z.number().int(),
  completionTokens: z.number().int(),
};
export const AiUsageSchema = z.object({
  totals: z.object(usageCounts),
  /** One entry per day (UTC, oldest first) for the last AI_USAGE_DAYS days, zero-filled. */
  daily: z.array(z.object({ date: z.string(), ...usageCounts })),
  byFeature: z.array(z.object({ feature: z.enum(AI_USAGE_FEATURES), ...usageCounts })),
  recent: z.array(
    z.object({
      id: z.uuid(),
      createdAt: z.iso.datetime(),
      feature: z.enum(AI_USAGE_FEATURES),
      outcome: z.string(),
      model: z.string(),
      /** Host of the provider this attempt used; null on rows from before backup providers. */
      provider: z.string().nullable(),
      productName: z.string().nullable(),
      promptTokens: z.number().int(),
      completionTokens: z.number().int(),
      durationMs: z.number().int(),
    }),
  ),
});
export type AiUsage = z.infer<typeof AiUsageSchema>;
