import { Inject, Injectable, Logger } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import { DB, type Db, comments, posts, products } from "@userhq/db";
import type { AiReplyInput, AiReplyResult } from "@userhq/types";
import type { z } from "zod";
import { ApiException } from "../common/api-error.filter.js";
import { AiProviderService } from "./ai-provider.service.js";
import { AiProviderClient, AiProviderError, type AiProvider, type ChatRequest } from "./provider-client.js";
import { extractJsonObject } from "./prompts.js";
import { ReplyResultSchema, buildReplyMessages } from "./assist-prompts.js";

/** Interactive admin assists (D-13, D-15). Both only return a draft: nothing here writes a comment or an entry. */
@Injectable()
export class AiAssistService {
  private readonly logger = new Logger(AiAssistService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly providers: AiProviderService,
    private readonly client: AiProviderClient,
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
    const log = (outcome: string, usage?: { promptTokens: number; completionTokens: number } | null) =>
      this.logger.log(
        `ai ${ctx.assist} workspace=${ctx.workspaceId} product=${ctx.productId} outcome=${outcome}` +
          (usage ? ` promptTokens=${usage.promptTokens} completionTokens=${usage.completionTokens}` : ""),
      );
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
}
