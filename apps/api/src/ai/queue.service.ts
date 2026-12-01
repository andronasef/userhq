import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from "@nestjs/common";
import { eq, sql } from "drizzle-orm";
import { PgBoss } from "pg-boss";
import { DB, type Db, comments, posts, products, workspaceAiProviders } from "@userhq/db";
import { ENV, type Env } from "../env.js";
import { AiUsageService } from "./usage.service.js";
import { AiTranslationService } from "./translation.service.js";
import { AiProviderError } from "./provider-client.js";

export const AI_TRANSLATE_QUEUE = "ai-translate";
export const AI_SWEEP_QUEUE = "ai-translate-sweep";
/** After this many 429 re-sends a rate limit falls back to the queue's normal retry (D-08). */
export const MAX_RATE_LIMITED_RESENDS = 10;
const MIN_RATE_LIMIT_DELAY_SECONDS = 30;
const SWEEP_CRON = "0 */12 * * *";
const SWEEP_LIMIT_PER_WORKSPACE = 500;
/**
 * A job runs its provider calls one after another: at most 7 for the longest content (about 5,100 characters,
 * 2 locales per call) plus 1 for locales the provider left out, each bounded by the 150 s deadline, so 8 x 150 s =
 * 1200 s per provider. Failover can run that on every provider (AI_MAX_PROVIDERS), so 3 x 1200 s = 3600 s.
 * Expiring earlier would let pg-boss retry a job whose original is still failing over and spending tokens.
 * test/ai-translation-budget.test.ts keeps this in step with the planner.
 */
export const TRANSLATE_JOB_EXPIRE_SECONDS = 4200;
const TRANSLATE_QUEUE_OPTIONS = {
  retryLimit: 8,
  retryDelay: 30,
  retryBackoff: true,
  retryDelayMax: 3600,
  expireInSeconds: TRANSLATE_JOB_EXPIRE_SECONDS,
  deleteAfterSeconds: 7 * 86400,
};

export type AiEntityKind = "comment" | "post";
/** Job payloads carry ids only (D-02): the handler re-reads the current row, and the key never leaves the service. */
export interface TranslateJob {
  kind: AiEntityKind;
  id: string;
  /** Only on jobs re-sent after a 429. */
  rateLimitedCount?: number;
}

@Injectable()
export class AiQueueService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(AiQueueService.name);
  private boss?: PgBoss;
  /**
   * workspaceId -> epoch ms until which a 429 told us to leave its provider alone. In memory: with several API
   * instances each learns it from its own first 429. (ponytail: move to a column if that proves too chatty.)
   */
  private readonly pausedUntil = new Map<string, number>();

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
    private readonly translation: AiTranslationService,
    private readonly usage: AiUsageService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    // Mirrors EmailWorker: tests start the queue explicitly.
    if (this.env.NODE_ENV === "test") return;
    try {
      await this.start();
    } catch (err) {
      // The API stays up; enqueue is a no-op until the next boot.
      this.logger.error(`pg-boss failed to start: ${(err as Error).message}`);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    const boss = this.boss;
    this.boss = undefined;
    await boss?.stop({ graceful: true, timeout: 20_000 }).catch(() => {});
  }

  async start(): Promise<void> {
    if (this.boss) return;
    const boss = new PgBoss({ connectionString: this.env.DATABASE_URL, max: 4, application_name: "userhq-pgboss" });
    // An unhandled 'error' event crashes Node.
    boss.on("error", err => this.logger.error(`pg-boss: ${err.message}`));
    await boss.start();
    // An existing queue keeps its policy; its retry settings are refreshed on every boot.
    if (await boss.getQueue(AI_TRANSLATE_QUEUE)) await boss.updateQueue(AI_TRANSLATE_QUEUE, TRANSLATE_QUEUE_OPTIONS);
    else await boss.createQueue(AI_TRANSLATE_QUEUE, { policy: "stately", ...TRANSLATE_QUEUE_OPTIONS });
    // One workspace never holds more than 2 active jobs across processes (T-10-15).
    await boss.work<TranslateJob>(
      AI_TRANSLATE_QUEUE,
      { localConcurrency: 4, groupConcurrency: 2, pollingIntervalSeconds: 1 },
      async jobs => {
        for (const job of jobs) await this.handle(job.data);
      },
    );
    if (!(await boss.getQueue(AI_SWEEP_QUEUE))) await boss.createQueue(AI_SWEEP_QUEUE, { policy: "singleton" });
    await boss.schedule(AI_SWEEP_QUEUE, SWEEP_CRON, null, { tz: "UTC" });
    await boss.work(AI_SWEEP_QUEUE, async () => {
      await this.usage.prune();
      await this.sweep();
    });
    this.boss = boss;
  }

  /** The entity's workspace and whether translation is allowed for it, derived from its own product join. */
  private async lookup(kind: AiEntityKind, id: string) {
    const cols = {
      workspaceId: products.workspaceId,
      enabled: products.aiTranslationEnabled,
      // EXISTS, not a join: several providers per workspace must never multiply rows.
      provider: sql<boolean>`EXISTS (SELECT 1 FROM ${workspaceAiProviders} WHERE ${workspaceAiProviders.workspaceId} = ${products.workspaceId})`,
    };
    const [row] =
      kind === "post"
        ? await this.db
            .select(cols)
            .from(posts)
            .innerJoin(products, eq(posts.productId, products.id))
            .where(eq(posts.id, id))
            .limit(1)
        : await this.db
            .select(cols)
            .from(comments)
            .innerJoin(posts, eq(comments.postId, posts.id))
            .innerJoin(products, eq(posts.productId, products.id))
            .where(eq(comments.id, id))
            .limit(1);
    return row?.provider && row.enabled ? { workspaceId: row.workspaceId } : null;
  }

  private send(boss: PgBoss, data: TranslateJob, workspaceId: string, startAfter?: number) {
    return boss.send(AI_TRANSLATE_QUEUE, data, {
      singletonKey: `${data.kind}:${data.id}`,
      group: { id: workspaceId },
      ...(startAfter ? { startAfter } : {}),
    });
  }

  /**
   * Call after the write has committed, never inside its transaction (the job must not run before the row
   * exists). Never throws: a missed enqueue costs a delayed translation, not a failed user action (D-08).
   */
  async enqueue(kind: AiEntityKind, id: string): Promise<void> {
    const boss = this.boss;
    if (!boss) return;
    try {
      const target = await this.lookup(kind, id);
      if (target) await this.send(boss, { kind, id }, target.workspaceId);
    } catch {
      this.logger.warn(`ai-translate enqueue failed for ${kind}:${id}`);
    }
  }

  /** One job. Throwing hands it to pg-boss backoff; returning completes it. */
  async handle(data: TranslateJob): Promise<void> {
    // D-12: a switched-off product or a removed provider makes queued jobs no-ops.
    const target = await this.lookup(data.kind, data.id);
    if (!target) return;
    // A 429 pauses the whole workspace, not just the job that saw it. handle() only ever sees the final error,
    // so this pause and the delayed re-send happen only when every provider failed; a primary 429 rescued by a
    // backup completes the job with no pause. Deferring is not a rate-limit retry, so rateLimitedCount is left alone.
    const pausedFor = (this.pausedUntil.get(target.workspaceId) ?? 0) - Date.now();
    if (pausedFor > 0 && this.boss) {
      await this.send(this.boss, data, target.workspaceId, Math.ceil(pausedFor / 1000));
      return;
    }
    this.pausedUntil.delete(target.workspaceId);
    try {
      if (data.kind === "post") await this.translation.translatePost(data.id);
      else await this.translation.translateComment(data.id);
    } catch (err) {
      if (err instanceof AiProviderError) {
        // ponytail: when the primary is rate limited and a backup's key is rejected, the last error (auth) drops the
        // job until the 12-hour sweep. Surface the most retryable error if that proves annoying.
        if (err.code === "provider_auth_failed" || err.code === "provider_model_not_found" || err.code === "ai_secrets_key_invalid") {
          // A bad or unreadable key will not fix itself on retry; the sweep re-queues once it is replaced.
          this.logger.warn(JSON.stringify({ kind: data.kind, id: data.id, workspaceId: target.workspaceId, code: err.code }));
          return;
        }
        const count = data.rateLimitedCount ?? 0;
        if (err.code === "provider_rate_limited" && count < MAX_RATE_LIMITED_RESENDS && this.boss) {
          // Complete this job and send a delayed copy: a thrown error would retry on pg-boss's own
          // schedule and ignore Retry-After.
          const delay = Math.max(err.retryAfterSeconds ?? 0, MIN_RATE_LIMIT_DELAY_SECONDS);
          this.pausedUntil.set(target.workspaceId, Date.now() + delay * 1000);
          await this.send(this.boss, { kind: data.kind, id: data.id, rateLimitedCount: count + 1 }, target.workspaceId, delay);
          return;
        }
      }
      throw err;
    }
  }

  /**
   * Re-queue rows whose translation is missing or stale, newest first, at most `limitPerWorkspace` per kind
   * (D-10). Also the backfill: rows from before the feature have no translated_hash. Returns the ids it
   * selected; duplicates are dropped by the queue's singleton key.
   * With workspaceId, only that workspace's rows (manual trigger from Settings -> AI).
   */
  async sweep(
    limitPerWorkspace = SWEEP_LIMIT_PER_WORKSPACE,
    workspaceId?: string,
  ): Promise<Record<AiEntityKind, string[]>> {
    const found: Record<AiEntityKind, string[]> = { comment: [], post: [] };
    const boss = this.boss;
    if (!boss) return found;
    const scope = workspaceId ? sql`AND ${products.workspaceId} = ${workspaceId}` : sql``;
    const eligible = (kind: AiEntityKind) =>
      kind === "comment"
        ? sql`SELECT ${comments.id} AS id, ${products.workspaceId} AS workspace_id,
                row_number() OVER (PARTITION BY ${products.workspaceId} ORDER BY ${comments.createdAt} DESC, ${comments.id} DESC) AS rn,
                ${comments.createdAt} AS created_at
              FROM ${comments}
              JOIN ${posts} ON ${posts.id} = ${comments.postId}
              JOIN ${products} ON ${products.id} = ${posts.productId}
              WHERE ${products.deletedAt} IS NULL AND ${products.aiTranslationEnabled}
                AND EXISTS (SELECT 1 FROM ${workspaceAiProviders} WHERE ${workspaceAiProviders.workspaceId} = ${products.workspaceId})
                AND ${comments.deletedAt} IS NULL AND ${posts.deletedAt} IS NULL AND ${posts.mergedIntoId} IS NULL
                AND ${comments.translatedHash} IS DISTINCT FROM ${comments.contentHash}
                ${scope}`
        : sql`SELECT ${posts.id} AS id, ${products.workspaceId} AS workspace_id,
                row_number() OVER (PARTITION BY ${products.workspaceId} ORDER BY ${posts.createdAt} DESC, ${posts.id} DESC) AS rn,
                ${posts.createdAt} AS created_at
              FROM ${posts}
              JOIN ${products} ON ${products.id} = ${posts.productId}
              WHERE ${products.deletedAt} IS NULL AND ${products.aiTranslationEnabled}
                AND EXISTS (SELECT 1 FROM ${workspaceAiProviders} WHERE ${workspaceAiProviders.workspaceId} = ${products.workspaceId})
                AND ${posts.deletedAt} IS NULL AND ${posts.mergedIntoId} IS NULL
                AND ${posts.translatedHash} IS DISTINCT FROM ${posts.contentHash}
                ${scope}`;
    for (const kind of ["comment", "post"] as const) {
      const { rows } = await this.db.execute<{ id: string; workspace_id: string }>(
        sql`SELECT id, workspace_id FROM (${eligible(kind)}) t WHERE rn <= ${limitPerWorkspace} ORDER BY created_at DESC, id DESC`,
      );
      for (const r of rows) {
        found[kind].push(r.id);
        try {
          await this.send(boss, { kind, id: r.id }, r.workspace_id);
        } catch {
          this.logger.warn(`ai-translate sweep enqueue failed for ${kind}`);
        }
      }
    }
    this.logger.log(JSON.stringify({ sweep: { comments: found.comment.length, posts: found.post.length } }));
    return found;
  }
}
