import { Inject, Injectable, Logger } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import { DB, type Db, comments, posts, products, workspaceAiProviders } from "@userhq/db";
import { SUPPORTED_LOCALES } from "@userhq/types";
import { ENV, type Env } from "../env.js";
import { decryptSecret, secretsKeyFromEnv } from "./secrets.js";
import { AiProviderClient, AiProviderError } from "./provider-client.js";
import {
  PostTranslationResultSchema,
  TranslationResultSchema,
  buildTranslationMessages,
  extractJsonObject,
} from "./prompts.js";

type Kind = "comment" | "post";
type Entry = Record<string, string | null>;
type Usage = { promptTokens: number; completionTokens: number };

/** Above this many characters the 13 targets are split over 3 calls (D-06). */
const CHUNK_CHARS = 1500;
const CHUNK_SIZES = [5, 4, 4];

interface Loaded {
  workspaceId: string;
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
    try {
      const provider = {
        baseUrl: row.baseUrl,
        model: row.model,
        apiKey: decryptSecret(secretsKey, row.apiKeyCiphertext, row.workspaceId),
      };
      const schema = kind === "post" ? PostTranslationResultSchema : TranslationResultSchema;
      const got: Record<string, Entry> = {};

      // One valid entry per requested locale, or nothing for it. Returns the detected source locale.
      const ask = async (targets: string[]): Promise<string> => {
        const res = await this.client.chat(provider, {
          messages: buildTranslationMessages(kind, row.fields, targets),
          temperature: 0.2,
          // Per-locale JSON overhead keeps tiny inputs from being cut off mid-object.
          maxTokens: Math.min(16_000, Math.ceil((text.length * targets.length * 1.3) / 3) + 40 * targets.length + 200),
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
      const groups: string[][] = [];
      if (text.length <= CHUNK_CHARS) groups.push(all);
      else {
        let at = 0;
        for (const n of CHUNK_SIZES) groups.push(all.slice(at, (at += n)));
      }

      // The first call's detected source locale is authoritative; later groups drop it from their targets.
      let source: string | null | undefined;
      for (const group of groups) {
        const asked = source === undefined ? group : group.filter(l => l !== source);
        if (asked.length === 0) continue;
        const detected = await ask(asked);
        if (source === undefined) {
          // Only a supported locale is ever stored or served; anything else ("und", a typo, an unsupported language) is unknown.
          const base = detected.trim().toLowerCase().split(/[-_]/)[0] ?? "";
          source = (SUPPORTED_LOCALES as readonly string[]).includes(base) ? base : null;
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
    } catch (err) {
      this.log(kind, id, row.workspaceId, err instanceof AiProviderError ? err.code : "failed");
      throw err instanceof AiProviderError ? err : new Error("translation failed");
    }
  }

  private log(kind: Kind, id: string, workspaceId: string, outcome: string, usage?: Usage | null) {
    this.logger.log(
      JSON.stringify({ kind, id, workspaceId, outcome, promptTokens: usage?.promptTokens, completionTokens: usage?.completionTokens }),
    );
  }
}
