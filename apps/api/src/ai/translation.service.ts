import { Inject, Injectable, Logger } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import { DB, type Db, comments, posts, products, workspaceAiProviders } from "@userhq/db";
import { SUPPORTED_LOCALES } from "@userhq/types";
import { ENV, type Env } from "../env.js";
import { decryptSecret, secretsKeyFromEnv } from "./secrets.js";
import { AiProviderClient, AiProviderError } from "./provider-client.js";
import { TranslationResultSchema, buildTranslationMessages, extractJsonObject } from "./prompts.js";

@Injectable()
export class AiTranslationService {
  private readonly logger = new Logger(AiTranslationService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
    private readonly client: AiProviderClient,
  ) {}

  /**
   * Translate one comment into every supported locale. The workspace comes from the row's own post/product
   * join, never from the job payload. Logs carry ids, an outcome code and token counts only.
   */
  async translateComment(id: string): Promise<void> {
    const [row] = await this.db
      .select({
        body: comments.body,
        hash: comments.contentHash,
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
    const secretsKey = secretsKeyFromEnv(this.env);
    if (!row || row.deletedAt || !row.enabled || !secretsKey) return;

    // Edit-race guard (D-09): every write is conditional on the hash read above.
    const write = (set: Partial<typeof comments.$inferInsert>) =>
      this.db
        .update(comments)
        .set(set)
        .where(and(eq(comments.id, id), eq(comments.contentHash, row.hash)));

    if (!/\p{L}/u.test(row.body)) {
      await write({ sourceLocale: null, translations: {}, translatedHash: row.hash });
      this.log(id, row.workspaceId, "skipped_no_letters");
      return;
    }

    try {
      const apiKey = decryptSecret(secretsKey, row.apiKeyCiphertext, row.workspaceId);
      const targets = [...SUPPORTED_LOCALES];
      const res = await this.client.chat(
        { baseUrl: row.baseUrl, apiKey, model: row.model },
        {
          messages: buildTranslationMessages("comment", { body: row.body }, targets),
          temperature: 0.2,
          maxTokens: Math.min(16_000, Math.ceil((row.body.length * targets.length * 1.3) / 3)),
          json: true,
        },
      );

      let parsed;
      try {
        parsed = TranslationResultSchema.parse(extractJsonObject(res.content));
      } catch {
        throw new AiProviderError("provider_bad_output");
      }
      const detected = parsed.sourceLocale.trim().toLowerCase().split(/[-_]/)[0] ?? "und";
      const source = detected === "und" ? null : detected;
      const translations: Record<string, { body: string }> = {};
      for (const locale of targets) {
        if (locale === source) continue;
        const body = parsed.translations[locale]?.body;
        if (!body) throw new AiProviderError("provider_bad_output");
        translations[locale] = { body };
      }
      await write({ sourceLocale: source, translations, translatedHash: row.hash });
      this.log(id, row.workspaceId, "translated", res.usage);
    } catch (err) {
      this.log(id, row.workspaceId, err instanceof AiProviderError ? err.code : "failed");
      throw err instanceof AiProviderError ? err : new Error("translation failed");
    }
  }

  private log(id: string, workspaceId: string, outcome: string, usage?: { promptTokens: number; completionTokens: number } | null) {
    this.logger.log(
      JSON.stringify({ kind: "comment", id, workspaceId, outcome, promptTokens: usage?.promptTokens, completionTokens: usage?.completionTokens }),
    );
  }
}
