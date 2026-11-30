import { notificationDestination } from "@userhq/types";
import { Injectable, Inject } from "@nestjs/common";
import { and, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import {
  DB,
  type Db,
  pushSubscriptions,
  pushPreferences,
  pushFollowedProducts,
  pushDeliveries,
  products,
  workspaces,
  workspaceMembers,
  posts,
  comments,
  user,
} from "@userhq/db";
import { ENV, type Env } from "../env.js";
import { getVapidKeys } from "./push.config.js";
import { OutboundHttp } from "../common/outbound-http.js";
import { ApiException } from "../common/api-error.filter.js";
import { postSlug } from "@userhq/types";
import { msg, pickCurrentTranslation } from "../i18n/messages.js";
import type {
  RegisterPushSubscriptionInput,
  PushSubscriptionResponse,
  PushPreferences,
  UpdatePushPreferencesInput,
  FollowedProductItem,
  VapidPublicKeyResponse,
  PushTestResponse,
} from "@userhq/types";

type DbOrTx = Db | any;

type PostTranslationRow = {
  sourceLocale: string | null;
  contentHash: string;
  translatedHash: string | null;
  translations: Record<string, { title: string; description: string | null }>;
};

@Injectable()
export class PushService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
    private readonly outbound: OutboundHttp,
  ) {}

  getVapidPublicKey(): VapidPublicKeyResponse {
    const keys = getVapidKeys(this.env);
    return { publicKey: keys.publicKey };
  }

  async registerSubscription(
    userId: string,
    input: RegisterPushSubscriptionInput,
  ): Promise<PushSubscriptionResponse> {
    await this.outbound.validateTarget(input.endpoint);
    const sub = await this.db.transaction(async (tx) => {
      // Account switch: holding both stored keys proves this browser profile owns the
      // endpoint. Delete (not reassign) so the old owner's queued deliveries cascade away.
      await tx
        .delete(pushSubscriptions)
        .where(
          and(
            eq(pushSubscriptions.endpoint, input.endpoint),
            ne(pushSubscriptions.userId, userId),
            eq(pushSubscriptions.p256dh, input.keys.p256dh),
            eq(pushSubscriptions.auth, input.keys.auth),
          ),
        );
      const [row] = await tx
        .insert(pushSubscriptions)
        .values({
          userId,
          endpoint: input.endpoint,
          p256dh: input.keys.p256dh,
          auth: input.keys.auth,
          userAgent: input.userAgent ?? null,
        })
        .onConflictDoUpdate({
          target: [pushSubscriptions.endpoint],
          set: {
            p256dh: input.keys.p256dh,
            auth: input.keys.auth,
            userAgent: input.userAgent ?? null,
            updatedAt: new Date(),
          },
          // Only the owner may refresh an existing row; anyone else gets no row back.
          setWhere: eq(pushSubscriptions.userId, userId),
        })
        .returning();
      return row;
    });
    if (!sub) {
      throw new ApiException(
        "push_endpoint_conflict",
        409,
        "This push endpoint is already registered to another account.",
      );
    }

    // Ensure default preferences exist
    await this.db
      .insert(pushPreferences)
      .values({
        userId,
      })
      .onConflictDoNothing();

    return {
      id: sub.id,
      endpoint: sub.endpoint,
      userAgent: sub.userAgent,
      createdAt: sub.createdAt.toISOString(),
    };
  }

  async unregisterSubscription(
    userId: string,
    endpoint: string,
  ): Promise<{ success: boolean }> {
    const result = await this.db
      .delete(pushSubscriptions)
      .where(
        and(
          eq(pushSubscriptions.userId, userId),
          eq(pushSubscriptions.endpoint, endpoint),
        ),
      );

    return { success: true };
  }

  async getPreferences(userId: string): Promise<PushPreferences> {
    const [pref] = await this.db
      .select()
      .from(pushPreferences)
      .where(eq(pushPreferences.userId, userId))
      .limit(1);

    if (!pref) {
      return {
        enabled: true,
        includePreviews: false,
        notifyReplies: true,
        notifyStatusChanges: true,
        notifyNewPosts: true,
        notifyNewComments: true,
      };
    }

    return {
      enabled: pref.enabled,
      includePreviews: pref.includePreviews,
      notifyReplies: pref.notifyReplies,
      notifyStatusChanges: pref.notifyStatusChanges,
      notifyNewPosts: pref.notifyNewPosts,
      notifyNewComments: pref.notifyNewComments,
    };
  }

  async updatePreferences(
    userId: string,
    input: UpdatePushPreferencesInput,
  ): Promise<PushPreferences> {
    const [existing] = await this.db
      .select()
      .from(pushPreferences)
      .where(eq(pushPreferences.userId, userId))
      .limit(1);

    if (!existing) {
      const [created] = await this.db
        .insert(pushPreferences)
        .values({
          userId,
          enabled: input.enabled ?? true,
          includePreviews: input.includePreviews ?? false,
          notifyReplies: input.notifyReplies ?? true,
          notifyStatusChanges: input.notifyStatusChanges ?? true,
          notifyNewPosts: input.notifyNewPosts ?? true,
          notifyNewComments: input.notifyNewComments ?? true,
        })
        .returning();

      return {
        enabled: created.enabled,
        includePreviews: created.includePreviews,
        notifyReplies: created.notifyReplies,
        notifyStatusChanges: created.notifyStatusChanges,
        notifyNewPosts: created.notifyNewPosts,
        notifyNewComments: created.notifyNewComments,
      };
    }

    const [updated] = await this.db
      .update(pushPreferences)
      .set({
        ...input,
        updatedAt: new Date(),
      })
      .where(eq(pushPreferences.userId, userId))
      .returning();

    return {
      enabled: updated.enabled,
      includePreviews: updated.includePreviews,
      notifyReplies: updated.notifyReplies,
      notifyStatusChanges: updated.notifyStatusChanges,
      notifyNewPosts: updated.notifyNewPosts,
      notifyNewComments: updated.notifyNewComments,
    };
  }

  async getFollowedProducts(userId: string): Promise<FollowedProductItem[]> {
    const rows = await this.db
      .select({
        productId: pushFollowedProducts.productId,
        productName: products.name,
        productSlug: products.slug,
        workspaceSlug: workspaces.slug,
        createdAt: pushFollowedProducts.createdAt,
      })
      .from(pushFollowedProducts)
      .innerJoin(products, eq(pushFollowedProducts.productId, products.id))
      .innerJoin(workspaces, eq(products.workspaceId, workspaces.id))
      // Current members only: a removed admin must not keep seeing the product (D-11).
      .innerJoin(
        workspaceMembers,
        and(
          eq(workspaceMembers.workspaceId, workspaces.id),
          eq(workspaceMembers.userId, pushFollowedProducts.userId),
        ),
      )
      .where(
        and(
          eq(pushFollowedProducts.userId, userId),
          isNull(products.deletedAt),
          isNull(workspaces.deletedAt),
        ),
      );

    return rows.map((r) => ({
      productId: r.productId,
      productName: r.productName,
      productSlug: r.productSlug,
      workspaceSlug: r.workspaceSlug,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  /** The caller must already be authorized: productId comes from TenantGuard, never from the client. */
  async followProduct(
    userId: string,
    productId: string,
  ): Promise<{ success: boolean }> {
    await this.db
      .insert(pushFollowedProducts)
      .values({
        userId,
        productId,
      })
      .onConflictDoNothing();

    return { success: true };
  }

  async unfollowProduct(
    userId: string,
    productId: string,
  ): Promise<{ success: boolean }> {
    await this.db
      .delete(pushFollowedProducts)
      .where(
        and(
          eq(pushFollowedProducts.userId, userId),
          eq(pushFollowedProducts.productId, productId),
        ),
      );

    return { success: true };
  }

  /** Stored language per recipient (D-17); missing or unset users get English through msg(). */
  private async localesFor(tx: DbOrTx, userIds: string[]): Promise<Map<string, string | null>> {
    if (userIds.length === 0) return new Map();
    const rows: { id: string; locale: string | null }[] = await tx
      .select({ id: user.id, locale: user.locale })
      .from(user)
      .where(inArray(user.id, userIds));
    return new Map(rows.map((r) => [r.id, r.locale]));
  }

  private async postTranslationRow(tx: DbOrTx, postId: string): Promise<PostTranslationRow | null> {
    const [row] = await tx
      .select({
        sourceLocale: posts.sourceLocale,
        contentHash: posts.contentHash,
        translatedHash: posts.translatedHash,
        translations: posts.translations,
      })
      .from(posts)
      .where(eq(posts.id, postId))
      .limit(1);
    return row ?? null;
  }

  /** Post title in the recipient's language when a current translation exists, else the original (D-17). */
  private titleFor(row: PostTranslationRow | null, locale: string | null, original: string): string {
    if (!row || !locale) return original;
    return pickCurrentTranslation(row, locale)?.title ?? original;
  }

  async enqueueTestPush(userId: string): Promise<PushTestResponse> {
    const subs = await this.db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, userId));

    if (subs.length === 0) {
      return { success: false, enqueuedCount: 0 };
    }

    const pref = await this.getPreferences(userId);
    const locale = (await this.localesFor(this.db, [userId])).get(userId);

    for (const sub of subs) {
      await this.db.insert(pushDeliveries).values({
        subscriptionId: sub.id,
        userId,
        eventType: "test",
        title: pref.includePreviews
          ? msg(locale, "pushTestTitlePreview")
          : msg(locale, "pushTestTitle"),
        body: pref.includePreviews
          ? msg(locale, "pushTestBodyPreview")
          : msg(locale, "pushTestBody"),
        url: "/",
        data: { test: true },
      });
    }

    return { success: true, enqueuedCount: subs.length };
  }

  /** Canonical portal post path, same shape as the web app's postHref. */
  private postUrl(o: {
    workspaceSlug: string;
    productSlug: string;
    postNumber: number;
    postTitle: string;
  }): string {
    const slug = postSlug(o.postTitle);
    return `/${o.workspaceSlug}/${o.productSlug}/p/${o.postNumber}${slug ? `-${slug}` : ""}`;
  }

  /**
   * Share-locks the product row until the caller's transaction ends and reports whether the Board is on.
   * A concurrent Board disable (UPDATE products) waits for this transaction, so its cleanup always sees
   * the rows inserted here (D-14).
   */
  private async lockBoardEnabled(
    tx: DbOrTx,
    workspaceId: string,
    productId: string,
  ): Promise<boolean> {
    const rows = await tx.execute(sql`
      SELECT 1 FROM products
      WHERE id = ${productId} AND workspace_id = ${workspaceId} AND board_enabled AND deleted_at IS NULL
      FOR SHARE
    `);
    return (rows.rows ?? rows).length > 0;
  }

  /**
   * Enqueues push deliveries for a status change.
   * Checks stakeholder preferences and product board_enabled status (D-02, D-10).
   */
  async enqueueStatusChangePush(
    tx: DbOrTx,
    opts: {
      workspaceId: string;
      productId: string;
      postId: string;
      actorId: string;
      postTitle: string;
      newStatusName: string;
      productSlug: string;
      workspaceSlug: string;
      postNumber: number;
    },
  ): Promise<void> {
    if (!(await this.lockBoardEnabled(tx, opts.workspaceId, opts.productId)))
      return;

    // Stakeholders: post author, voters, and non-deleted commenters, excluding actor
    const stakeholders = await tx.execute(sql<{ user_id: string }>`
      SELECT DISTINCT user_id FROM (
        SELECT author_id AS user_id FROM posts WHERE id = ${opts.postId}
        UNION
        SELECT user_id FROM votes WHERE post_id = ${opts.postId}
        UNION
        SELECT author_id AS user_id FROM comments WHERE post_id = ${opts.postId} AND deleted_at IS NULL
      ) s
      WHERE user_id IS NOT NULL AND user_id != ${opts.actorId}
    `);

    const rows: { user_id: string }[] = stakeholders.rows ?? stakeholders;
    if (rows.length === 0) return;

    const userIds = rows.map((r) => r.user_id).filter(Boolean);

    // Fetch preferences for stakeholders
    const prefs = await tx
      .select()
      .from(pushPreferences)
      .where(inArray(pushPreferences.userId, userIds));

    const prefMap = new Map<string, PushPreferences>();
    for (const p of prefs) {
      prefMap.set(p.userId, p);
    }

    // Fetch active subscriptions
    const subs = await tx
      .select()
      .from(pushSubscriptions)
      .where(inArray(pushSubscriptions.userId, userIds));

    const postUrl = this.postUrl(opts);
    const locales = await this.localesFor(tx, userIds);
    const postRow = await this.postTranslationRow(tx, opts.postId);

    for (const sub of subs) {
      const locale = locales.get(sub.userId);
      const userPref = prefMap.get(sub.userId) ?? {
        enabled: true,
        includePreviews: false,
        notifyReplies: true,
        notifyStatusChanges: true,
        notifyNewPosts: true,
        notifyNewComments: true,
      };

      if (!userPref.enabled || !userPref.notifyStatusChanges) {
        continue;
      }

      const title = userPref.includePreviews
        ? msg(locale, "pushStatusTitlePreview", {
            title: this.titleFor(postRow, locale ?? null, opts.postTitle),
          })
        : msg(locale, "pushStatusTitle");

      const body = userPref.includePreviews
        ? msg(locale, "pushStatusBodyPreview", { status: opts.newStatusName })
        : msg(locale, "pushStatusBody");

      await tx.insert(pushDeliveries).values({
        subscriptionId: sub.id,
        userId: sub.userId,
        eventType: "status_change",
        title,
        body,
        url: notificationDestination(postUrl, "push", "status"),
        data: {
          postId: opts.postId,
          productId: opts.productId,
          newStatusName: opts.newStatusName,
        },
      });
    }
  }

  /**
   * Enqueues push deliveries for a reply to a comment or post.
   */
  async enqueueReplyPush(
    tx: DbOrTx,
    opts: {
      workspaceId: string;
      productId: string;
      postId: string;
      commentId: string;
      parentCommentId?: string | null;
      actorId: string;
      actorName: string;
      commentContent: string;
      postTitle: string;
      productSlug: string;
      workspaceSlug: string;
      postNumber: number;
    },
  ): Promise<void> {
    if (!(await this.lockBoardEnabled(tx, opts.workspaceId, opts.productId)))
      return;

    // Recipient: if nested reply, author of parent comment; else author of post
    let targetUserId: string | null = null;
    if (opts.parentCommentId) {
      const [parent] = await tx
        .select({ authorId: comments.authorId })
        .from(comments)
        .where(eq(comments.id, opts.parentCommentId))
        .limit(1);
      targetUserId = parent?.authorId ?? null;
    } else {
      const [post] = await tx
        .select({ authorId: posts.authorId })
        .from(posts)
        .where(eq(posts.id, opts.postId))
        .limit(1);
      targetUserId = post?.authorId ?? null;
    }

    if (!targetUserId || targetUserId === opts.actorId) {
      return;
    }

    const pref = await this.getPreferences(targetUserId);
    if (!pref.enabled || !pref.notifyReplies) {
      return;
    }

    const subs = await tx
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, targetUserId));

    const postUrl = this.postUrl(opts);
    const locale = (await this.localesFor(tx, [targetUserId])).get(targetUserId);

    for (const sub of subs) {
      const title = pref.includePreviews
        ? msg(locale, "pushReplyTitlePreview", { name: opts.actorName })
        : msg(locale, "pushReplyTitle");

      const snippet =
        opts.commentContent.length > 80
          ? `${opts.commentContent.slice(0, 77)}...`
          : opts.commentContent;

      const body = pref.includePreviews
        ? snippet
        : msg(locale, "pushReplyBody");

      await tx.insert(pushDeliveries).values({
        subscriptionId: sub.id,
        userId: sub.userId,
        eventType: "comment_reply",
        title,
        body,
        url: notificationDestination(postUrl, "push", "reply"),
        data: {
          postId: opts.postId,
          productId: opts.productId,
          commentId: opts.commentId,
        },
      });
    }
  }

  /**
   * Enqueues push deliveries for a new post to admins following the product.
   */
  async enqueueNewPostPush(
    tx: DbOrTx,
    opts: {
      workspaceId: string;
      productId: string;
      postId: string;
      actorId: string;
      postTitle: string;
      productName: string;
      productSlug: string;
      workspaceSlug: string;
      postNumber: number;
    },
  ): Promise<void> {
    if (!(await this.lockBoardEnabled(tx, opts.workspaceId, opts.productId)))
      return;

    // Users following this product, excluding actor
    const followers = await tx
      .select({ userId: pushFollowedProducts.userId })
      .from(pushFollowedProducts)
      .innerJoin(
        workspaceMembers,
        and(
          eq(workspaceMembers.workspaceId, opts.workspaceId),
          eq(workspaceMembers.userId, pushFollowedProducts.userId),
        ),
      )
      .where(
        and(
          eq(pushFollowedProducts.productId, opts.productId),
          sql`${pushFollowedProducts.userId} != ${opts.actorId}`,
        ),
      );

    if (followers.length === 0) return;

    const followerUserIds = followers.map((f: { userId: string }) => f.userId);

    const subs = await tx
      .select()
      .from(pushSubscriptions)
      .where(inArray(pushSubscriptions.userId, followerUserIds));

    const postUrl = this.postUrl(opts);
    const locales = await this.localesFor(tx, followerUserIds);

    for (const sub of subs) {
      const pref = await this.getPreferences(sub.userId);
      if (!pref.enabled || !pref.notifyNewPosts) {
        continue;
      }
      const locale = locales.get(sub.userId);

      // A new post has no translation yet, so the title stays original.
      const title = pref.includePreviews
        ? msg(locale, "pushNewPostTitlePreview", { product: opts.productName })
        : msg(locale, "pushNewPostTitle");

      const body = pref.includePreviews
        ? opts.postTitle
        : msg(locale, "pushNewPostBody");

      await tx.insert(pushDeliveries).values({
        subscriptionId: sub.id,
        userId: sub.userId,
        eventType: "new_post",
        title,
        body,
        url: notificationDestination(postUrl, "push", "new_post"),
        data: {
          postId: opts.postId,
          productId: opts.productId,
        },
      });
    }
  }

  /**
   * Enqueues push deliveries for a new comment to product followers.
   */
  async enqueueNewCommentPush(
    tx: DbOrTx,
    opts: {
      workspaceId: string;
      productId: string;
      postId: string;
      commentId: string;
      actorId: string;
      actorName: string;
      postTitle: string;
      productName: string;
      productSlug: string;
      workspaceSlug: string;
      postNumber: number;
    },
  ): Promise<void> {
    if (!(await this.lockBoardEnabled(tx, opts.workspaceId, opts.productId)))
      return;

    const followers = await tx
      .select({ userId: pushFollowedProducts.userId })
      .from(pushFollowedProducts)
      .innerJoin(
        workspaceMembers,
        and(
          eq(workspaceMembers.workspaceId, opts.workspaceId),
          eq(workspaceMembers.userId, pushFollowedProducts.userId),
        ),
      )
      .where(
        and(
          eq(pushFollowedProducts.productId, opts.productId),
          sql`${pushFollowedProducts.userId} != ${opts.actorId}`,
        ),
      );

    if (followers.length === 0) return;

    const followerUserIds = followers.map((f: { userId: string }) => f.userId);

    const subs = await tx
      .select()
      .from(pushSubscriptions)
      .where(inArray(pushSubscriptions.userId, followerUserIds));

    const postUrl = this.postUrl(opts);
    const locales = await this.localesFor(tx, followerUserIds);
    const postRow = await this.postTranslationRow(tx, opts.postId);

    for (const sub of subs) {
      const pref = await this.getPreferences(sub.userId);
      if (!pref.enabled || !pref.notifyNewComments) {
        continue;
      }
      const locale = locales.get(sub.userId);

      const title = pref.includePreviews
        ? msg(locale, "pushNewCommentTitlePreview", { product: opts.productName })
        : msg(locale, "pushNewCommentTitle");

      const body = pref.includePreviews
        ? msg(locale, "pushNewCommentBodyPreview", {
            title: this.titleFor(postRow, locale ?? null, opts.postTitle),
          })
        : msg(locale, "pushNewCommentBody");

      await tx.insert(pushDeliveries).values({
        subscriptionId: sub.id,
        userId: sub.userId,
        eventType: "new_comment",
        title,
        body,
        url: notificationDestination(postUrl, "push", "new_comment"),
        data: {
          postId: opts.postId,
          productId: opts.productId,
          commentId: opts.commentId,
        },
      });
    }
  }
}
