import { Inject, Injectable, Logger } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import { DB, type Db, comments, posts, products, workspaceAiProviders } from "@userhq/db";
import { SUPPORTED_LOCALES } from "@userhq/types";
import { ENV, type Env } from "../env.js";
import { decryptSecret, secretsKeyFromEnv } from "./secrets.js";
import { AiProviderClient, AiProviderError } from "./provider-client.js";
import { AiUsageService } from "./usage.service.js";
import {
  PostTranslationResultSchema,
  TranslationResultSchema,
  buildTranslationMessages,
  extractJsonObject,
} from "./prompts.js";

type Kind = "comment" | "post";
type Entry = Record<string, string | null>;
type Usage = { promptTokens: number; completionTokens: number };

/** Output tokens one call is planned to produce. Longer content splits its targets over more calls (D-06). */
const CALL_TOKEN_BUDGET = 5000;
/** A call gets this plus 20 ms per requested output token (about 50 tokens/s), capped. */
const BASE_DEADLINE_MS = 30_000;
const MAX_DEADLINE_MS = 150_000;

/** max_tokens for translating `textLength` characters into `targets` languages (JSON overhead per locale included). */
export const translationMaxTokens = (textLength: number, targets: number): number =>
  Math.min(16_000, Math.ceil((textLength * targets * 1.3) / 3) + 40 * targets + 200);

/** Deadline that a call of `maxTokens` can plausibly meet on a mid-tier hosted or a local model. */
export const translationDeadlineMs = (maxTokens: number): number => Math.min(MAX_DEADLINE_MS, BASE_DEADLINE_MS + maxTokens * 20);

const NOT_A_LANGUAGE = new Set(["und", "mul", "mis", "zxx"]);
/** language[-script][-region], the only tag shapes we trust the model to have meant. */
const LANGUAGE_TAG = /^[a-z]{2,3}(-[a-z]{4})?(-([a-z]{2}|\d{3}))?$/;

/**
 * The detected source language reduced to its base subtag ("pt-BR" -> "pt"). Any well-formed language is kept,
 * including ones outside SUPPORTED_LOCALES (the admin notice needs "it"); "und", a typo or garbage is null.
 */
export function normalizeSourceLocale(detected: string): string | null {
  const tag = detected.trim().toLowerCase().replace(/_/g, "-");
  if (!LANGUAGE_TAG.test(tag)) return null;
  const base = tag.split("-")[0]!;
  return NOT_A_LANGUAGE.has(base) ? null : base;
}

/** Splits the targets into evenly sized calls that each fit CALL_TOKEN_BUDGET (at least one locale per call). */
export function planTranslationCalls(all: readonly string[], textLength: number): string[][] {
  const perLocale = translationMaxTokens(textLength, 1) - 200;
  const perCall = Math.max(1, Math.floor((CALL_TOKEN_BUDGET - 200) / perLocale));
  const calls = Math.ceil(all.length / perCall);
  const groups: string[][] = [];
  let at = 0;
  for (let i = 0; i < calls; i++) {
    const n = Math.floor(all.length / calls) + (i < all.length % calls ? 1 : 0);
    groups.push(all.slice(at, (at += n)));
  }
  return groups;
}

interface Loaded {
  workspaceId: string;
  productId: string;
  hash: string;
  translatedHash: string | null;
  fields: Entry;
  baseUrl: string;
  model: string;
  apiKeyCiphertext: string;
  /** Edit-race guard (D-09): every write is conditional on the hash read at load time. */
  write(set: { sourceLocale: string | null; translations: Record<string, Entry>; translatedHash: string }): Promise<void>;
}

@Injectable()
export class AiTranslationService {
  private readonly logger = new Logger(AiTranslationService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
    private readonly client: AiProviderClient,
    private readonly usage: AiUsageService,
  ) {}

  translateComment(id: string): Promise<void> {
    return this.run("comment", id);
  }

  translatePost(id: string): Promise<void> {
    return this.run("post", id);
  }

  /** The workspace comes from the row's own post/product join, never from the job payload. */
  private async load(kind: Kind, id: string): Promise<Loaded | null> {
    if (kind === "comment") {
      const [row] = await this.db
        .select({
          body: comments.body,
          hash: comments.contentHash,
          translatedHash: comments.translatedHash,
          deletedAt: comments.deletedAt,
          workspaceId: products.workspaceId,
          productId: products.id,
          enabled: products.aiTranslationEnabled,
          baseUrl: workspaceAiProviders.baseUrl,
          model: workspaceAiProviders.model,
          apiKeyCiphertext: workspaceAiProviders.apiKeyCiphertext,
        })
        .from(comments)
        .innerJoin(posts, eq(comments.postId, posts.id))
        .innerJoin(products, eq(posts.productId, products.id))
        .innerJoin(workspaceAiProviders, eq(workspaceAiProviders.workspaceId, products.workspaceId))
        .where(eq(comments.id, id))
        .limit(1);
      if (!row || row.deletedAt || !row.enabled) return null;
      return {
        ...row,
        fields: { body: row.body },
        write: async set => {
          await this.db
            .update(comments)
            .set({ ...set, translations: set.translations as Record<string, { body: string }> })
            .where(and(eq(comments.id, id), eq(comments.contentHash, row.hash)));
        },
      };
    }
    const [row] = await this.db
      .select({
        title: posts.title,
        description: posts.description,
        hash: posts.contentHash,
        translatedHash: posts.translatedHash,
        deletedAt: posts.deletedAt,
        mergedIntoId: posts.mergedIntoId,
        workspaceId: products.workspaceId,
        productId: products.id,
        enabled: products.aiTranslationEnabled,
        baseUrl: workspaceAiProviders.baseUrl,
        model: workspaceAiProviders.model,
        apiKeyCiphertext: workspaceAiProviders.apiKeyCiphertext,
      })
      .from(posts)
      .innerJoin(products, eq(posts.productId, products.id))
      .innerJoin(workspaceAiProviders, eq(workspaceAiProviders.workspaceId, products.workspaceId))
      .where(eq(posts.id, id))
      .limit(1);
    if (!row || row.deletedAt || row.mergedIntoId || !row.enabled) return null;
    return {
      ...row,
      fields: { title: row.title, description: row.description || null },
      write: async set => {
        await this.db
          .update(posts)
          .set({ ...set, translations: set.translations as Record<string, { title: string; description: string | null }> })
          .where(and(eq(posts.id, id), eq(posts.contentHash, row.hash)));
      },
    };
  }

  /**
   * Translate one comment or post into every supported locale. Logs carry ids, an outcome code and token
   * counts only.
   */
  private async run(kind: Kind, id: string): Promise<void> {
    const row = await this.load(kind, id);
    const secretsKey = secretsKeyFromEnv(this.env);
    if (!row || !secretsKey) return;
    // Already current (a duplicate job, or the sweep racing a finished one): no provider call.
    if (row.translatedHash === row.hash) return;

    const text = Object.values(row.fields).filter(Boolean).join("\n");
    if (!/\p{L}/u.test(text)) {
      await row.write({ sourceLocale: null, translations: {}, translatedHash: row.hash });
      this.log(kind, id, row.workspaceId, "skipped_no_letters");
      return;
    }

    const usage: Usage = { promptTokens: 0, completionTokens: 0 };
    const startedAt = Date.now();
    const record = (outcome: string) =>
      this.usage.record({
        workspaceId: row.workspaceId,
        productId: row.productId,
        feature: kind === "post" ? "translate_post" : "translate_comment",
        outcome,
        model: row.model,
        usage,
        startedAt,
      });
    try {
      const provider = {
        baseUrl: row.baseUrl,
        model: row.model,
        apiKey: this.openKey(secretsKey, row.apiKeyCiphertext, row.workspaceId),
      };
      const schema = kind === "post" ? PostTranslationResultSchema : TranslationResultSchema;
      const got: Record<string, Entry> = {};

      // One valid entry per requested locale, or nothing for it. Returns the detected source locale.
      const ask = async (targets: string[]): Promise<string> => {
        const maxTokens = translationMaxTokens(text.length, targets.length);
        const res = await this.client.chat(provider, {
          messages: buildTranslationMessages(kind, row.fields, targets),
          temperature: 0.2,
          // Per-locale JSON overhead keeps tiny inputs from being cut off mid-object.
          maxTokens,
          deadlineMs: translationDeadlineMs(maxTokens),
          json: true,
        });
        if (res.usage) {
          usage.promptTokens += res.usage.promptTokens;
          usage.completionTokens += res.usage.completionTokens;
        }
        let parsed;
        try {
          parsed = schema.parse(extractJsonObject(res.content));
        } catch {
          throw new AiProviderError("provider_bad_output");
        }
        const entries = parsed.translations as Record<string, Record<string, string | null | undefined> | undefined>;
        for (const locale of targets) {
          const e = entries[locale];
          if (kind === "comment") {
            if (e?.body) got[locale] = { body: e.body };
          } else if (e?.title && (!row.fields.description || e.description)) {
            got[locale] = { title: e.title, description: row.fields.description ? (e.description as string) : null };
          }
        }
        return parsed.sourceLocale;
      };

      const all: string[] = [...SUPPORTED_LOCALES];
      const groups = planTranslationCalls(all, text.length);

      // The first call's detected source locale is authoritative; later groups drop it from their targets.
      let source: string | null | undefined;
      for (const group of groups) {
        const asked = source === undefined ? group : group.filter(l => l !== source);
        if (asked.length === 0) continue;
        const detected = await ask(asked);
        if (source === undefined) {
          source = normalizeSourceLocale(detected);
        }
      }

      const expected = all.filter(l => l !== source);
      let missing = expected.filter(l => !got[l]);
      if (missing.length > 0) {
        await ask(missing);
        missing = expected.filter(l => !got[l]);
        // Never store a partial result as current; the job retries.
        if (missing.length > 0) throw new AiProviderError("provider_bad_output");
      }
      const translations: Record<string, Entry> = {};
      for (const l of expected) translations[l] = got[l]!;
      await row.write({ sourceLocale: source ?? null, translations, translatedHash: row.hash });
      this.log(kind, id, row.workspaceId, "translated", usage);
      await record("ok");
    } catch (err) {
      this.log(kind, id, row.workspaceId, err instanceof AiProviderError ? err.code : "failed");
      await record(err instanceof AiProviderError ? err.code : "failed");
      throw err instanceof AiProviderError ? err : new Error("translation failed");
    }
  }

  /** A key that no longer opens is a terminal, named failure, not a generic retryable error. */
  private openKey(secretsKey: Buffer, ciphertext: string, workspaceId: string): string {
    try {
      return decryptSecret(secretsKey, ciphertext, workspaceId);
    } catch {
      throw new AiProviderError("ai_secrets_key_invalid");
    }
  }

  private log(kind: Kind, id: string, workspaceId: string, outcome: string, usage?: Usage | null) {
    this.logger.log(
      JSON.stringify({ kind, id, workspaceId, outcome, promptTokens: usage?.promptTokens, completionTokens: usage?.completionTokens }),
    );
  }
}
