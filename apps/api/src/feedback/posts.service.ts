import { Injectable, Inject, Optional } from "@nestjs/common";
import { eq, and, isNull, sql, notInArray, desc, asc, getTableName } from "drizzle-orm";
import {
  DB,
  type Db,
  products,
  workspaces,
  statuses,
  categories,
  posts,
  votes,
  comments,
  postMutes,
  postActivity,
  user,
  roadmapItems,
  workspaceApiKeys,
} from "@userhq/db";
import {
  type CreatePostInput,
  type UpdatePostInput,
  type PostCreated,
  type BoardQuery,
  type PublicBoardPage,
  type PublicPostPage,
  type PublicAuthor,
  type PostViewer,
  type PostTranslationView,
  type TimelineItem,
  postSlug,
  BOARD_PAGE_SIZE,
  DEFAULT_LOCALE,
  type ProductFeatures,
  type SupportedLocale,
} from "@userhq/types";
import { ApiException } from "../common/api-error.filter.js";
import { isWorkspaceAdmin, isFeedbackAdmin } from "./membership.js";
import { type Actor, keySource } from "../auth/principal.js";
import { prefixTsQuery, postSearchMatch, postSearchRank } from "./search.js";
import { encodeBoardCursor, decodeBoardCursor } from "./cursor.js";
import { CommentsService } from "./comments.service.js";
import { enqueueWebhookEvent } from "../webhooks/outbox.js";
import { emailEnabled } from "../email/outbox.js";
import { parseUserAgent } from "./device-info.js";
import { PushService } from "../push/push.service.js";
import { AiQueueService } from "../ai/queue.service.js";
import { AiProviderService } from "../ai/ai-provider.service.js";
import { getPublicBadgesForUsers } from "../badges/badges.service.js";

export function engagedSql(postsTable: typeof posts = posts) {
  const tableName = getTableName(postsTable);
  return sql<boolean>`(
    EXISTS (SELECT 1 FROM ${votes} v WHERE v.post_id = ${sql.raw(`"${tableName}"."id"`)} AND v.user_id <> ${sql.raw(`"${tableName}"."author_id"`)})
    OR EXISTS (SELECT 1 FROM ${comments} c WHERE c.post_id = ${sql.raw(`"${tableName}"."id"`)} AND c.author_id <> ${sql.raw(`"${tableName}"."author_id"`)} AND c.deleted_at IS NULL)
  )`;
}

export async function assertCategory(
  tx: Db | any,
  productId: string,
  categoryId?: string | null
): Promise<string | null> {
  const prodCategories = await tx
    .select({ id: categories.id })
    .from(categories)
    .where(eq(categories.productId, productId));

  if (prodCategories.length > 0) {
    if (!categoryId) {
      throw new ApiException("category_required", 400, "Choose a category.");
    }
    const match = prodCategories.find((c: { id: string }) => c.id === categoryId);
    if (!match) {
      throw new ApiException(
        "category_invalid",
        400,
        "Choose a category from the list."
      );
    }
    return categoryId;
  }

  if (categoryId) {
    throw new ApiException(
      "category_invalid",
      400,
      "Choose a category from the list."
    );
  }

  return null;
}

@Injectable()
export class PostsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly commentsService: CommentsService,
    @Optional() private readonly pushService?: PushService,
    @Optional() private readonly aiQueue?: AiQueueService,
    @Optional() private readonly aiProvider?: AiProviderService
  ) {}

  async createPost(
    portal: { workspaceId: string; productId: string },
    currentUser: Actor,
    input: CreatePostInput,
    userAgent?: string | null,
    apiKeyId?: string | null
  ): Promise<PostCreated> {
    const isAdmin = await isFeedbackAdmin(
      this.db,
      currentUser,
      portal.workspaceId
    );
    const deviceInfo = parseUserAgent(userAgent);

    const post = await this.db.transaction(async (tx) => {
      const [{ n }] = await tx
        .update(products)
        .set({ nextPostNumber: sql`${products.nextPostNumber} + 1` })
        .where(eq(products.id, portal.productId))
        .returning({ n: sql<number>`${products.nextPostNumber} - 1` });

      const verifiedCategoryId = await assertCategory(
        tx,
        portal.productId,
        input.categoryId
      );

      const [def] = await tx
        .select({ id: statuses.id })
        .from(statuses)
        .where(
          and(
            eq(statuses.productId, portal.productId),
            eq(statuses.isDefault, true)
          )
        )
        .limit(1);

      if (!def) {
        throw new ApiException(
          "internal_error",
          500,
          "Product has no default status."
        );
      }

      const [newPost] = await tx
        .insert(posts)
        .values({
          productId: portal.productId,
          number: n,
          title: input.title,
          description: input.description ?? null,
          statusId: def.id,
          categoryId: verifiedCategoryId,
          authorId: currentUser.id,
          authorIsAdmin: isAdmin,
          voteCount: currentUser.apiPrincipal ? 0 : 1,
          deviceInfo,
          createdByApiKeyId: apiKeyId ?? null,
        })
        .returning({
          id: posts.id,
          number: posts.number,
          title: posts.title,
        });

      if (!currentUser.apiPrincipal) {
        await tx.insert(votes).values({ postId: newPost.id, userId: currentUser.id });
      }

      await enqueueWebhookEvent(tx, {
        workspaceId: portal.workspaceId,
        productId: portal.productId,
        eventType: "post.created",
        data: {
          id: newPost.id,
          number: newPost.number,
          title: newPost.title,
          description: input.description ?? null,
          authorId: currentUser.id,
          categoryId: verifiedCategoryId,
          statusId: def.id,
        },
      });

      if (this.pushService) {
        const [prod] = await tx
          .select({
            name: products.name,
            slug: products.slug,
            workspaceSlug: workspaces.slug,
          })
          .from(products)
          .innerJoin(workspaces, eq(products.workspaceId, workspaces.id))
          .where(eq(products.id, portal.productId))
          .limit(1);

        if (prod) {
          await this.pushService.enqueueNewPostPush(tx, {
            workspaceId: portal.workspaceId,
            productId: portal.productId,
            postId: newPost.id,
            actorId: currentUser.id,
            postTitle: newPost.title,
            productName: prod.name,
            productSlug: prod.slug,
            workspaceSlug: prod.workspaceSlug,
            postNumber: newPost.number,
          });
        }
      }

      return newPost;
    });

    // After commit, so the job cannot run before the row exists. Never throws.
    await this.aiQueue?.enqueue("post", post.id);

    return {
      number: post.number,
      slug: postSlug(post.title),
    };
  }

  async updatePost(
    portal: { workspaceId: string; productId: string },
    currentUser: Actor,
    postNumber: number,
    input: UpdatePostInput
  ): Promise<PostCreated> {
    const isAdmin = await isFeedbackAdmin(
      this.db,
      currentUser,
      portal.workspaceId
    );

    const { id, ...result } = await this.db.transaction(async (tx) => {
      const [post] = await tx
        .select({
          id: posts.id,
          number: posts.number,
          authorId: posts.authorId,
          version: posts.version,
        })
        .from(posts)
        .where(
          and(
            eq(posts.productId, portal.productId),
            eq(posts.number, postNumber),
            isNull(posts.deletedAt),
            isNull(posts.mergedIntoId)
          )
        )
        .for("update");

      if (!post) {
        throw new ApiException(
          "post_not_found",
          404,
          "This post was removed or merged. Go back to the board."
        );
      }

      const isAuthor = post.authorId === currentUser.id;
      if (!isAuthor && !isAdmin) {
        throw new ApiException("not_allowed", 403, "Not allowed.");
      }

      if (!isAdmin) {
        const [engagedResult] = await tx
          .select({ engaged: engagedSql() })
          .from(posts)
          .where(eq(posts.id, post.id))
          .limit(1);

        if (engagedResult?.engaged) {
          throw new ApiException(
            "post_locked",
            403,
            "Locked after someone else voted or commented."
          );
        }
      }

      const verifiedCategoryId = await assertCategory(
        tx,
        portal.productId,
        input.categoryId
      );

      const [updated] = await tx
        .update(posts)
        .set({
          title: input.title,
          description: input.description ?? null,
          categoryId: verifiedCategoryId,
          version: sql`${posts.version} + 1`,
          editedAt: sql`now()`,
        })
        .where(
          and(
            eq(posts.id, post.id),
            eq(posts.version, input.version),
            isNull(posts.deletedAt)
          )
        )
        .returning({
          number: posts.number,
          title: posts.title,
        });

      if (!updated) {
        const [still] = await tx
          .select({ id: posts.id })
          .from(posts)
          .where(
            and(
              eq(posts.id, post.id),
              isNull(posts.deletedAt),
              isNull(posts.mergedIntoId)
            )
          );
        if (!still) {
          throw new ApiException(
            "post_not_found",
            404,
            "This post was removed or merged. Go back to the board."
          );
        }
        throw new ApiException(
          "edit_conflict",
          409,
          "Someone else changed this while you were editing. Reload to see their version, then try again."
        );
      }

      await enqueueWebhookEvent(tx, {
        workspaceId: portal.workspaceId,
        productId: portal.productId,
        eventType: "post.updated",
        data: {
          id: post.id,
          number: updated.number,
          title: updated.title,
          description: input.description ?? null,
          categoryId: verifiedCategoryId,
        },
      });

      return {
        id: post.id,
        number: updated.number,
        slug: postSlug(updated.title),
      };
    });

    await this.aiQueue?.enqueue("post", id);
    return result;
  }

  async deletePost(
    portal: { workspaceId: string; productId: string },
    currentUser: Actor,
    postNumber: number
  ): Promise<void> {
    const isAdmin = await isFeedbackAdmin(
      this.db,
      currentUser,
      portal.workspaceId
    );

    return this.db.transaction(async (tx) => {
      const [post] = await tx
        .select({
          id: posts.id,
          authorId: posts.authorId,
        })
        .from(posts)
        .where(
          and(
            eq(posts.productId, portal.productId),
            eq(posts.number, postNumber),
            isNull(posts.deletedAt),
            isNull(posts.mergedIntoId)
          )
        )
        .for("update");

      if (!post) {
        throw new ApiException(
          "post_not_found",
          404,
          "This post was removed or merged. Go back to the board."
        );
      }

      const isAuthor = post.authorId === currentUser.id;
      if (!isAuthor && !isAdmin) {
        throw new ApiException("not_allowed", 403, "Not allowed.");
      }

      if (!isAdmin) {
        const [engagedResult] = await tx
          .select({ engaged: engagedSql() })
          .from(posts)
          .where(eq(posts.id, post.id))
          .limit(1);

        if (engagedResult?.engaged) {
          throw new ApiException(
            "post_locked",
            403,
            "Locked after someone else voted or commented."
          );
        }
      }

      const [deleted] = await tx
        .update(posts)
        .set({
          deletedAt: sql`now()`,
          deletedById: currentUser.id,
        })
        .where(and(eq(posts.id, post.id), isNull(posts.deletedAt)))
        .returning({ id: posts.id });

      if (!deleted) {
        throw new ApiException(
          "post_not_found",
          404,
          "This post was removed or merged. Go back to the board."
        );
      }

      await enqueueWebhookEvent(tx, {
        workspaceId: portal.workspaceId,
        productId: portal.productId,
        eventType: "post.deleted",
        data: {
          id: post.id,
          number: postNumber,
        },
      });
    });
  }

  async listBoard(
    portal: { workspaceId: string; productId: string },
    viewerId: string | null,
    query?: BoardQuery,
    viewerLocale: SupportedLocale = DEFAULT_LOCALE
  ): Promise<PublicBoardPage> {
    const statusWhere =
      query?.status === "all"
        ? undefined
        : query?.status
          ? eq(posts.statusId, query.status)
          : notInArray(statuses.type, ["completed", "closed"]);

    const categoryWhere = query?.category
      ? eq(posts.categoryId, query.category)
      : undefined;

    const tsQuery = query?.q ? prefixTsQuery(query.q) : null;
    const searchWhere = tsQuery
      ? postSearchMatch(query!.q!, tsQuery)
      : undefined;

    const effectiveSort = query?.sort ?? (tsQuery ? "match" : "top");
    const orderClauses =
      effectiveSort === "new"
        ? [desc(posts.createdAt), desc(posts.id)]
        : effectiveSort === "match" && tsQuery
          ? [
              sql`${postSearchRank(tsQuery)} DESC`,
              desc(posts.voteCount),
              desc(posts.id),
            ]
          : [desc(posts.voteCount), desc(posts.createdAt), desc(posts.id)];

    const offset = query?.cursor ? decodeBoardCursor(query.cursor) : 0;

    const rows = await this.db
      .select({
        number: posts.number,
        title: posts.title,
        description: posts.description,
        voteCount: posts.voteCount,
        createdAt: posts.createdAt,
        sourceLocale: posts.sourceLocale,
        translation: currentPostTranslation(viewerLocale),
        statusId: statuses.id,
        statusName: statuses.name,
        statusColor: statuses.color,
        statusType: statuses.type,
        categoryId: categories.id,
        categoryName: categories.name,
        commentCount: sql<number>`(SELECT count(*)::int FROM ${comments} c WHERE c.post_id = ${posts.id} AND c.deleted_at IS NULL)`,
        voted: viewerId
          ? sql<boolean>`EXISTS (SELECT 1 FROM ${votes} v WHERE v.post_id = ${posts.id} AND v.user_id = ${viewerId})`
          : sql<boolean>`false`,
      })
      .from(posts)
      .innerJoin(statuses, eq(posts.statusId, statuses.id))
      .leftJoin(categories, eq(posts.categoryId, categories.id))
      .where(
        and(
          eq(posts.productId, portal.productId),
          isNull(posts.deletedAt),
          isNull(posts.mergedIntoId),
          statusWhere,
          categoryWhere,
          searchWhere
        )
      )
      .orderBy(...orderClauses)
      .offset(offset)
      .limit(BOARD_PAGE_SIZE + 1);

    const hasMore = rows.length > BOARD_PAGE_SIZE;
    const pageRows = hasMore ? rows.slice(0, BOARD_PAGE_SIZE) : rows;
    const nextCursor = hasMore
      ? encodeBoardCursor(offset + BOARD_PAGE_SIZE)
      : null;

    return {
      posts: pageRows.map((r) => ({
        number: r.number,
        slug: postSlug(r.title),
        title: r.title,
        description: r.description,
        voteCount: r.voteCount,
        voted: Boolean(r.voted),
        commentCount: Number(r.commentCount),
        createdAt: r.createdAt.toISOString(),
        status: {
          id: r.statusId,
          name: r.statusName,
          color: r.statusColor,
          type: r.statusType,
        },
        category:
          r.categoryId && r.categoryName
            ? { id: r.categoryId, name: r.categoryName }
            : null,
        sourceLocale: r.sourceLocale,
        translation: toPostTranslation(r.translation, viewerLocale),
      })),
      nextCursor,
    };
  }

  async getPostPage(
    portal: { workspaceId: string; productId: string },
    viewerId: string | null,
    postNumber: number,
    // Required: a forgotten projection must be a compile error, never a silent admin view (AF-02).
    projection: { kind: "admin" } | { kind: "public"; features: ProductFeatures },
    viewerLocale: SupportedLocale = DEFAULT_LOCALE,
  ): Promise<PublicPostPage> {
    const includeRoadmap =
      projection.kind === "admin" || projection.features.roadmap;
    const [row] = await this.db
      .select({
        id: posts.id,
        number: posts.number,
        title: posts.title,
        description: posts.description,
        voteCount: posts.voteCount,
        createdAt: posts.createdAt,
        editedAt: posts.editedAt,
        version: posts.version,
        authorId: posts.authorId,
        authorIsAdmin: posts.authorIsAdmin,
        mergedIntoId: posts.mergedIntoId,
        deviceInfo: posts.deviceInfo,
        sourceLocale: posts.sourceLocale,
        translation: currentPostTranslation(viewerLocale),
        statusId: statuses.id,
        statusName: statuses.name,
        statusColor: statuses.color,
        statusType: statuses.type,
        categoryId: categories.id,
        categoryName: categories.name,
        authorName: user.name,
        authorImage: user.image,
        authorDeletedAt: user.deletedAt,
        roadmapItemId: posts.roadmapItemId,
        publicRoadmapTitle: roadmapItems.publicTitle,
        createdByApiKeyId: posts.createdByApiKeyId,
        apiKeyName: workspaceApiKeys.name,
      })
      .from(posts)
      .innerJoin(statuses, eq(posts.statusId, statuses.id))
      .leftJoin(categories, eq(posts.categoryId, categories.id))
      .innerJoin(user, eq(posts.authorId, user.id))
      .leftJoin(workspaceApiKeys, eq(posts.createdByApiKeyId, workspaceApiKeys.id))
      .leftJoin(
        roadmapItems,
        and(
          eq(posts.roadmapItemId, roadmapItems.id),
          eq(roadmapItems.isPublic, true),
          includeRoadmap ? undefined : sql`false`
        )
      )
      .where(
        and(
          eq(posts.productId, portal.productId),
          eq(posts.number, postNumber),
          isNull(posts.deletedAt)
        )
      )
      .limit(1);

    if (!row) {
      throw new ApiException("post_not_found", 404, "Post not found.");
    }

    if (row.mergedIntoId) {
      const [target] = await this.db
        .select({ number: posts.number, title: posts.title })
        .from(posts)
        .where(
          and(
            eq(posts.id, row.mergedIntoId),
            eq(posts.productId, portal.productId),
            isNull(posts.deletedAt)
          )
        )
        .limit(1);

      if (!target) {
        throw new ApiException("post_not_found", 404, "Post not found.");
      }

      return {
        kind: "redirect",
        number: target.number,
        slug: postSlug(target.title),
      };
    }

    const userBadgesMap = await getPublicBadgesForUsers(this.db, portal.productId, [row.authorId]);
    const authorBadges = userBadgesMap.get(row.authorId) ?? [];

    const author: PublicAuthor = row.authorDeletedAt
      ? { name: null, image: null, isAdmin: false, deleted: true, badges: [] }
      : {
          name: row.authorName,
          image: row.authorImage,
          isAdmin: row.authorIsAdmin,
          deleted: false,
          badges: authorBadges,
        };

    let viewer: PostViewer = {
      signedIn: false,
      voted: false,
      isAuthor: false,
      isAdmin: false,
      inConversation: false,
      muted: false,
      commentEmailsOn: false,
      canEdit: false,
      canDelete: false,
      aiReplies: false,
      enabledLocales: null,
    };

    if (viewerId) {
      const isAuthor = row.authorId === viewerId;

      const [
        isAdmin,
        [voteRow],
        [ownComment],
        [muteRow],
        [viewerUser],
        [engagedResult],
      ] = await Promise.all([
        isWorkspaceAdmin(this.db, viewerId, portal.workspaceId),
        this.db
          .select({ postId: votes.postId })
          .from(votes)
          .where(and(eq(votes.postId, row.id), eq(votes.userId, viewerId)))
          .limit(1),
        isAuthor
          ? Promise.resolve([null])
          : this.db
              .select({ id: comments.id })
              .from(comments)
              .where(
                and(
                  eq(comments.postId, row.id),
                  eq(comments.authorId, viewerId),
                  isNull(comments.deletedAt)
                )
              )
              .limit(1),
        this.db
          .select({ userId: postMutes.userId })
          .from(postMutes)
          .where(and(eq(postMutes.postId, row.id), eq(postMutes.userId, viewerId)))
          .limit(1),
        this.db
          .select({ commentEmails: user.commentEmails })
          .from(user)
          .where(eq(user.id, viewerId))
          .limit(1),
        this.db
          .select({ engaged: engagedSql() })
          .from(posts)
          .where(eq(posts.id, row.id))
          .limit(1),
      ]);

      const isEngaged = Boolean(engagedResult?.engaged);
      const canManage = isAdmin || (isAuthor && !isEngaged);

      viewer = {
        signedIn: true,
        voted: Boolean(voteRow),
        isAuthor,
        isAdmin,
        inConversation: isAuthor || Boolean(ownComment),
        muted: Boolean(muteRow),
        commentEmailsOn: emailEnabled() && (viewerUser?.commentEmails ?? true),
        canEdit: canManage,
        canDelete: canManage,
        aiReplies: false,
        enabledLocales: null,
      };
      if (isAdmin) {
        viewer = { ...viewer, ...(await adminAiView(this.db, this.aiProvider, portal.workspaceId, portal.productId)) };
      }
    }

    const timeline = await loadTimeline(
      this.db,
      row.id,
      { userId: viewerId, isAdmin: viewer.isAdmin },
      this.commentsService,
      portal.productId,
      viewerLocale,
    );

    return {
      kind: "post",
      post: {
        number: row.number,
        slug: postSlug(row.title),
        title: row.title,
        description: row.description,
        voteCount: row.voteCount,
        createdAt: row.createdAt.toISOString(),
        editedAt: row.editedAt ? row.editedAt.toISOString() : null,
        version: row.version,
        status: {
          id: row.statusId,
          name: row.statusName,
          color: row.statusColor,
          type: row.statusType,
        },
        category:
          row.categoryId && row.categoryName
            ? { id: row.categoryId, name: row.categoryName }
            : null,
        author,
        roadmapItem: includeRoadmap && row.roadmapItemId && row.publicRoadmapTitle
          ? {
              id: row.roadmapItemId,
              title: row.publicRoadmapTitle,
            }
          : null,
        deviceInfo: viewer.isAdmin ? (row.deviceInfo ?? null) : null,
        source: keySource(row.createdByApiKeyId, row.apiKeyName),
        sourceLocale: row.sourceLocale,
        translation: toPostTranslation(row.translation, viewerLocale),
      },
      viewer,
      timeline,
    };
  }
}

/**
 * The posts.translations entry for one locale, only while current (translated_hash = content_hash, D-09) and the
 * source language differs. Never select the whole translations column (payload x13).
 */
export function currentPostTranslation(locale: SupportedLocale) {
  return sql<unknown>`CASE WHEN ${posts.translatedHash} = ${posts.contentHash} AND ${posts.sourceLocale} IS DISTINCT FROM ${locale}::text THEN ${posts.translations} -> ${locale}::text END`;
}

export function toPostTranslation(raw: unknown, locale: SupportedLocale): PostTranslationView | null {
  if (!raw || typeof raw !== "object") return null;
  const { title, description } = raw as { title?: unknown; description?: unknown };
  if (typeof title !== "string" || title === "") return null;
  return { locale, title, description: typeof description === "string" ? description : null };
}

/** Admin-only read: the product's enabled locales (AIT-07 notice) and whether Write with AI can be offered. */
export async function adminAiView(
  db: Db,
  aiProvider: AiProviderService | undefined,
  workspaceId: string,
  productId: string
): Promise<{ aiReplies: boolean; enabledLocales: string[] | null }> {
  const [product] = await db
    .select({ aiRepliesEnabled: products.aiRepliesEnabled, locales: products.locales })
    .from(products)
    .where(and(eq(products.id, productId), eq(products.workspaceId, workspaceId)))
    .limit(1);
  if (!product) return { aiReplies: false, enabledLocales: null };
  const aiReplies =
    product.aiRepliesEnabled && aiProvider !== undefined && (await aiProvider.getSettings(workspaceId)).configured;
  return { aiReplies, enabledLocales: product.locales.enabledLocales };
}

export async function loadTimeline(
  db: Db,
  postId: string,
  viewer: { userId: string | null; isAdmin: boolean },
  commentsService?: CommentsService,
  productId?: string,
  viewerLocale: SupportedLocale = DEFAULT_LOCALE,
): Promise<TimelineItem[]> {
  const service = commentsService ?? new CommentsService(db);
  const commentRows = await db
    .select({
      id: comments.id,
      postId: comments.postId,
      parentId: comments.parentId,
      authorId: comments.authorId,
      isAdmin: comments.isAdmin,
      body: comments.body,
      version: comments.version,
      editedAt: comments.editedAt,
      deletedAt: comments.deletedAt,
      createdAt: comments.createdAt,
      deviceInfo: comments.deviceInfo,
      createdByApiKeyId: comments.createdByApiKeyId,
      apiKeyName: workspaceApiKeys.name,
      authorName: user.name,
      authorImage: user.image,
      authorDeletedAt: user.deletedAt,
      sourceLocale: comments.sourceLocale,
      // Only the viewer's entry, and only while current; never the whole translations column (payload x13).
      translatedBody: sql<string | null>`CASE WHEN ${comments.translatedHash} = ${comments.contentHash} AND ${comments.sourceLocale} IS DISTINCT FROM ${viewerLocale}::text THEN ${comments.translations} -> ${viewerLocale}::text ->> 'body' END`,
    })
    .from(comments)
    .leftJoin(user, eq(comments.authorId, user.id))
    .leftJoin(workspaceApiKeys, eq(comments.createdByApiKeyId, workspaceApiKeys.id))
    .where(eq(comments.postId, postId))
    .orderBy(asc(comments.createdAt), asc(comments.id));

  let resolvedProductId = productId;
  if (!resolvedProductId && commentRows.length > 0) {
    const [p] = await db
      .select({ productId: posts.productId })
      .from(posts)
      .where(eq(posts.id, postId))
      .limit(1);
    resolvedProductId = p?.productId;
  }

  const authorIds = Array.from(new Set(commentRows.map((r) => r.authorId)));
  const badgesByUserId = resolvedProductId
    ? await getPublicBadgesForUsers(db, resolvedProductId, authorIds)
    : undefined;

  const commentTimeline = service.shapeTimeline(
    commentRows.map(({ translatedBody, ...r }) => ({
      ...r,
      translation: translatedBody === null ? null : { locale: viewerLocale, body: translatedBody },
    })),
    {
      userId: viewer.userId,
      isAdmin: viewer.isAdmin,
    },
    badgesByUserId
  );

  const activityRows = await db
    .select({
      id: postActivity.id,
      statusName: postActivity.statusName,
      statusColor: postActivity.statusColor,
      note: postActivity.note,
      createdAt: postActivity.createdAt,
      apiKeyId: postActivity.apiKeyId,
      apiKeyName: workspaceApiKeys.name,
      actorName: user.name,
      actorImage: user.image,
      actorDeletedAt: user.deletedAt,
    })
    .from(postActivity)
    .leftJoin(user, eq(postActivity.actorId, user.id))
    .leftJoin(workspaceApiKeys, eq(postActivity.apiKeyId, workspaceApiKeys.id))
    .where(eq(postActivity.postId, postId))
    .orderBy(asc(postActivity.createdAt), asc(postActivity.id));

  const activityItems: { item: TimelineItem; createdAt: Date; id: string }[] =
    activityRows.map((r) => ({
      item: {
        kind: "activity",
        activity: {
          id: r.id,
          actor: r.actorDeletedAt
            ? { name: null, image: null, isAdmin: false, deleted: true }
            : {
                name: r.actorName ?? null,
                image: r.actorImage ?? null,
                isAdmin: true,
                deleted: false,
              },
          statusName: r.statusName,
          statusColor: r.statusColor,
          note: r.note,
          source: keySource(r.apiKeyId, r.apiKeyName),
          createdAt: r.createdAt.toISOString(),
        },
      },
      createdAt: r.createdAt,
      id: r.id,
    }));

  const commentItems: { item: TimelineItem; createdAt: Date; id: string }[] =
    commentTimeline.map((item) => {
      const id =
        item.kind === "comment"
          ? item.comment.id
          : item.kind === "stub"
            ? item.id
            : item.activity.id;
      const matchingRow = commentRows.find((r) => r.id === id);
      return {
        item,
        createdAt: matchingRow ? matchingRow.createdAt : new Date(0),
        id,
      };
    });

  const combinedTimeline = [...commentItems, ...activityItems].sort((a, b) => {
    const timeDiff = a.createdAt.getTime() - b.createdAt.getTime();
    if (timeDiff !== 0) return timeDiff;
    return a.id.localeCompare(b.id);
  });

  return combinedTimeline.map((c) => c.item);
}
