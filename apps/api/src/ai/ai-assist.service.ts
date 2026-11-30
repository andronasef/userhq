import { Inject, Injectable, Logger } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import { DB, type Db, comments, posts, products } from "@userhq/db";
import {
  AiEntryTranslateResultSchema,
  EntryTextsResultSchema,
  type AiEntryTranslateInput,
  type AiEntryTranslateResult,
  type AiReplyInput,
  type AiReplyResult,
  type RichTextDoc,
} from "@userhq/types";
import type { z } from "zod";
import { ApiException } from "../common/api-error.filter.js";
import { AiProviderService } from "./ai-provider.service.js";
import { AiProviderClient, AiProviderError, type AiProvider, type ChatRequest } from "./provider-client.js";
import { AiUsageService } from "./usage.service.js";
import { extractJsonObject } from "./prompts.js";
import {
  ReplyResultSchema,
  buildEntryTextsMessages,
  buildReplyMessages,
  extractDocTexts,
  rebuildDocTexts,
} from "./assist-prompts.js";

const sendable = (v: string | null | undefined): v is string => typeof v === "string" && /\S/.test(v);

/** Interactive admin assists (D-13, D-15). Both only return a draft: nothing here writes a comment or an entry. */
@Injectable()
export class AiAssistService {
  private readonly logger = new Logger(AiAssistService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly providers: AiProviderService,
    private readonly client: AiProviderClient,
    private readonly usage: AiUsageService,
  ) {}

  /** The product switch and the workspace provider must both be on, else 409 ai_not_configured. */
  private async gate(workspaceId: string, productId: string, switchName: "aiRepliesEnabled" | "aiTranslationEnabled") {
    const [product] = await this.db
      .select({ enabled: products[switchName], locales: products.locales })
      .from(products)
      .where(and(eq(products.id, productId), eq(products.workspaceId, workspaceId)))
      .limit(1);
    if (!product) throw new ApiException("not_found", 404, "Not found.");
    const provider = product.enabled ? await this.providers.loadRuntime(workspaceId) : null;
    if (!provider) throw new ApiException("ai_not_configured", 409, "AI is not configured for this product.");
    return { provider, locales: product.locales };
  }

  /** One provider call, parsed and validated. Provider and output failures become ai_* errors; logs carry no content. */
  private async complete<S extends z.ZodType>(
    ctx: { workspaceId: string; productId: string; assist: string },
    provider: AiProvider,
    request: ChatRequest,
    schema: S,
  ): Promise<z.output<S>> {
    const startedAt = Date.now();
    const feature = ctx.assist === "reply" ? "reply" : "translate_entry";
    const log = (outcome: string, usage?: { promptTokens: number; completionTokens: number } | null) => {
      void this.usage.record({ workspaceId: ctx.workspaceId, productId: ctx.productId, feature, outcome, model: provider.model, usage, startedAt });
      this.logger.log(
        `ai ${ctx.assist} workspace=${ctx.workspaceId} product=${ctx.productId} outcome=${outcome}` +
          (usage ? ` promptTokens=${usage.promptTokens} completionTokens=${usage.completionTokens}` : ""),
      );
    };
    let result;
    try {
      result = await this.client.chat(provider, request);
    } catch (e) {
      if (!(e instanceof AiProviderError)) throw e;
      log(e.code);
      if (e.code === "provider_rate_limited") throw new ApiException("ai_rate_limited", 429, "The AI provider is rate limiting requests.");
      if (e.code === "provider_bad_output") throw new ApiException("ai_bad_output", 502, "The AI provider returned an unusable answer.");
      throw new ApiException("ai_provider_error", 502, "The AI provider could not complete the request.");
    }
    let parsed;
    try {
      parsed = schema.safeParse(extractJsonObject(result.content));
    } catch {
      parsed = null;
    }
    if (!parsed?.success) {
      log("ai_bad_output", result.usage);
      throw new ApiException("ai_bad_output", 502, "The AI provider returned an unusable answer.");
    }
    log("ok", result.usage);
    return parsed.data;
  }

  async draftReply(workspaceId: string, productId: string, input: AiReplyInput): Promise<AiReplyResult> {
    const { provider } = await this.gate(workspaceId, productId, "aiRepliesEnabled");

    const [post] = await this.db
      .select({ id: posts.id, title: posts.title, description: posts.description, sourceLocale: posts.sourceLocale })
      .from(posts)
      .where(and(eq(posts.productId, productId), eq(posts.number, input.postNumber), isNull(posts.deletedAt), isNull(posts.mergedIntoId)))
      .limit(1);
    if (!post) throw new ApiException("not_found", 404, "Not found.");

    let parent: { body: string; sourceLocale: string | null } | null = null;
    if (input.parentCommentId) {
      [parent = null] = await this.db
        .select({ body: comments.body, sourceLocale: comments.sourceLocale })
        .from(comments)
        .where(and(eq(comments.id, input.parentCommentId), eq(comments.postId, post.id), isNull(comments.deletedAt)))
        .limit(1);
      if (!parent) throw new ApiException("not_found", 404, "Not found.");
    }

    const targetLocale = parent?.sourceLocale ?? post.sourceLocale ?? null;
    const result = await this.complete(
      { workspaceId, productId, assist: "reply" },
      provider,
      {
        messages: buildReplyMessages({
          targetLocale,
          postTitle: post.title,
          postDescription: post.description,
          parentBody: parent?.body ?? null,
          notes: input.notes,
        }),
        temperature: 0.4,
        maxTokens: 1500,
        json: true,
        deadlineMs: 60_000,
      },
      ReplyResultSchema,
    );
    return { body: result.body, locale: targetLocale ?? result.locale };
  }
  /**
   * Translate one entry's public text into one enabled locale (D-15). Nothing is saved: the client fills the tab
   * as a draft. The input type carries only public fields and this method reads no roadmap table, so internal
   * roadmap data cannot reach the provider.
   */
  async translateEntry(workspaceId: string, productId: string, input: AiEntryTranslateInput): Promise<AiEntryTranslateResult> {
    const { provider, locales } = await this.gate(workspaceId, productId, "aiTranslationEnabled");
    if (input.targetLocale === input.sourceLocale || !locales.enabledLocales.includes(input.targetLocale)) {
      throw new ApiException("validation_failed", 400, "Choose an enabled language other than the source.");
    }

    // Plain fields first (nulls and blanks are kept as they are), then the rich-text text nodes.
    let plain: Array<string | null | undefined>;
    let doc: RichTextDoc | null;
    switch (input.kind) {
      case "changelog":
        plain = [input.fields.title, input.fields.summary];
        doc = input.fields.content ?? null;
        break;
      case "faq":
        plain = [input.fields.question];
        doc = input.fields.answer;
        break;
      case "roadmap":
        plain = [input.fields.publicTitle, input.fields.publicDescription];
        doc = null;
        break;
    }
    const strings = [...plain.filter(sendable), ...(doc ? extractDocTexts(doc) : [])];
    const { kind, targetLocale: locale } = input;
    const finish = (p: Array<string | null | undefined>, d: RichTextDoc | null) => {
      const fields =
        kind === "changelog"
          ? { title: p[0] ?? undefined, summary: p[1], content: d }
          : kind === "faq"
            ? { question: p[0] ?? undefined, answer: d ?? undefined }
            : { publicTitle: p[0], publicDescription: p[1] };
      const parsed = AiEntryTranslateResultSchema.safeParse({ kind, locale, fields });
      if (!parsed.success) throw new ApiException("ai_bad_output", 502, "The AI provider returned an unusable answer.");
      return parsed.data;
    };
    if (strings.length === 0) return finish(plain, doc);

    const chars = strings.reduce((n, t) => n + t.length, 0);
    const { texts } = await this.complete(
      { workspaceId, productId, assist: "translate-entry" },
      provider,
      {
        messages: buildEntryTextsMessages(input.sourceLocale, input.targetLocale, strings),
        temperature: 0.2,
        maxTokens: Math.min(16_000, Math.ceil((chars * 1.3) / 3) + 256),
        json: true,
        deadlineMs: 90_000,
      },
      EntryTextsResultSchema,
    );
    if (texts.length !== strings.length) {
      this.logger.log(`ai translate-entry workspace=${workspaceId} product=${productId} outcome=ai_bad_output count`);
      throw new ApiException("ai_bad_output", 502, "The AI provider returned an unusable answer.");
    }

    const rest = [...texts];
    const translatedPlain = plain.map(v => (sendable(v) ? rest.shift()! : v));
    return finish(translatedPlain, doc ? rebuildDocTexts(doc, rest) : null);
  }
}
