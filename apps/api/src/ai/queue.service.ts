import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from "@nestjs/common";
import { eq } from "drizzle-orm";
import { PgBoss } from "pg-boss";
import { DB, type Db, comments, posts, products, workspaceAiProviders } from "@userhq/db";
import { ENV, type Env } from "../env.js";
import { AiTranslationService } from "./translation.service.js";

export const AI_TRANSLATE_QUEUE = "ai-translate";

export type AiEntityKind = "comment" | "post";
/** Job payloads carry ids only (D-02): the handler re-reads the current row, and the key never leaves the service. */
interface TranslateJob {
  kind: AiEntityKind;
  id: string;
}

@Injectable()
export class AiQueueService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(AiQueueService.name);
  private boss?: PgBoss;

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
    private readonly translation: AiTranslationService,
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
    if (!(await boss.getQueue(AI_TRANSLATE_QUEUE))) {
      await boss.createQueue(AI_TRANSLATE_QUEUE, {
        policy: "stately",
        retryLimit: 3,
        retryDelay: 30,
        retryBackoff: true,
        expireInSeconds: 300,
        deleteAfterSeconds: 7 * 86400,
      });
    }
    await boss.work<TranslateJob>(
      AI_TRANSLATE_QUEUE,
      { localConcurrency: 4, pollingIntervalSeconds: 1 },
      async jobs => {
        for (const job of jobs) {
          if (job.data.kind === "comment") await this.translation.translateComment(job.data.id);
          else if (job.data.kind === "post") await this.translation.translatePost(job.data.id);
        }
      },
    );
    this.boss = boss;
  }

  /**
   * Call after the write has committed, never inside its transaction (the job must not run before the row
   * exists). Never throws: a missed enqueue costs a delayed translation, not a failed user action (D-08).
   */
  async enqueue(kind: AiEntityKind, id: string): Promise<void> {
    const boss = this.boss;
    if (!boss) return;
    try {
      const cols = { workspaceId: products.workspaceId, enabled: products.aiTranslationEnabled, provider: workspaceAiProviders.workspaceId };
      const [row] =
        kind === "post"
          ? await this.db
              .select(cols)
              .from(posts)
              .innerJoin(products, eq(posts.productId, products.id))
              .leftJoin(workspaceAiProviders, eq(workspaceAiProviders.workspaceId, products.workspaceId))
              .where(eq(posts.id, id))
              .limit(1)
          : await this.db
              .select(cols)
              .from(comments)
              .innerJoin(posts, eq(comments.postId, posts.id))
              .innerJoin(products, eq(posts.productId, products.id))
              .leftJoin(workspaceAiProviders, eq(workspaceAiProviders.workspaceId, products.workspaceId))
              .where(eq(comments.id, id))
              .limit(1);
      if (!row?.provider || !row.enabled) return;
      const data: TranslateJob = { kind, id };
      await boss.send(AI_TRANSLATE_QUEUE, data, { singletonKey: `${kind}:${id}`, group: { id: row.workspaceId } });
    } catch {
      this.logger.warn(`ai-translate enqueue failed for ${kind}:${id}`);
    }
  }
}
