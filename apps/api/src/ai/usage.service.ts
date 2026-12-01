import { Inject, Injectable, Logger } from "@nestjs/common";
import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { DB, type Db, aiUsageEvents, products } from "@userhq/db";
import { AI_USAGE_DAYS, AI_USAGE_FEATURES, type AiUsage, type AiUsageFeature } from "@userhq/types";

export interface AiUsageRecord {
  workspaceId: string;
  productId?: string | null;
  feature: AiUsageFeature;
  outcome: string;
  model: string;
  /** Host of the provider this attempt used. */
  provider?: string | null;
  usage?: { promptTokens: number; completionTokens: number } | null;
  startedAt: number;
}

const RECENT_LIMIT = 50;
const DAY_MS = 86_400_000;

@Injectable()
export class AiUsageService {
  private readonly logger = new Logger(AiUsageService.name);

  constructor(@Inject(DB) private readonly db: Db) {}

  /** Best effort: a failed insert is logged and swallowed, never turned into a failed AI operation. */
  async record(r: AiUsageRecord): Promise<void> {
    try {
      await this.db.insert(aiUsageEvents).values({
        workspaceId: r.workspaceId,
        productId: r.productId ?? null,
        feature: r.feature,
        outcome: r.outcome,
        model: r.model,
        provider: r.provider ?? null,
        promptTokens: r.usage?.promptTokens ?? 0,
        completionTokens: r.usage?.completionTokens ?? 0,
        durationMs: Math.max(0, Date.now() - r.startedAt),
      });
    } catch {
      this.logger.warn(`ai usage insert failed workspace=${r.workspaceId}`);
    }
  }

  async prune(): Promise<void> {
    await this.db.delete(aiUsageEvents).where(lt(aiUsageEvents.createdAt, new Date(Date.now() - AI_USAGE_DAYS * DAY_MS)));
  }

  async summary(workspaceId: string, now = new Date()): Promise<AiUsage> {
    const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const since = new Date(today - (AI_USAGE_DAYS - 1) * DAY_MS);
    const scope = and(eq(aiUsageEvents.workspaceId, workspaceId), gte(aiUsageEvents.createdAt, since));
    const counts = {
      requests: sql<number>`count(*)::int`,
      failed: sql<number>`(count(*) filter (where ${aiUsageEvents.outcome} <> 'ok'))::int`,
      promptTokens: sql<number>`coalesce(sum(${aiUsageEvents.promptTokens}), 0)::int`,
      completionTokens: sql<number>`coalesce(sum(${aiUsageEvents.completionTokens}), 0)::int`,
    };
    const day = sql<string>`to_char(${aiUsageEvents.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`;

    const [daily, byFeature, recent] = await Promise.all([
      this.db.select({ date: day, ...counts }).from(aiUsageEvents).where(scope).groupBy(day),
      this.db.select({ feature: aiUsageEvents.feature, ...counts }).from(aiUsageEvents).where(scope).groupBy(aiUsageEvents.feature),
      this.db
        .select({
          id: aiUsageEvents.id,
          createdAt: aiUsageEvents.createdAt,
          feature: aiUsageEvents.feature,
          outcome: aiUsageEvents.outcome,
          model: aiUsageEvents.model,
          provider: aiUsageEvents.provider,
          productName: products.name,
          promptTokens: aiUsageEvents.promptTokens,
          completionTokens: aiUsageEvents.completionTokens,
          durationMs: aiUsageEvents.durationMs,
        })
        .from(aiUsageEvents)
        .leftJoin(products, eq(products.id, aiUsageEvents.productId))
        .where(scope)
        .orderBy(desc(aiUsageEvents.createdAt))
        .limit(RECENT_LIMIT),
    ]);

    const zero = { requests: 0, failed: 0, promptTokens: 0, completionTokens: 0 };
    const byDate = new Map(daily.map(d => [d.date, d]));
    const days = Array.from({ length: AI_USAGE_DAYS }, (_, i) => {
      const date = new Date(since.getTime() + i * DAY_MS).toISOString().slice(0, 10);
      const d = byDate.get(date);
      return { date, ...zero, ...(d && { requests: d.requests, failed: d.failed, promptTokens: d.promptTokens, completionTokens: d.completionTokens }) };
    });
    const totals = days.reduce(
      (t, d) => ({
        requests: t.requests + d.requests,
        failed: t.failed + d.failed,
        promptTokens: t.promptTokens + d.promptTokens,
        completionTokens: t.completionTokens + d.completionTokens,
      }),
      zero,
    );
    const known = new Set<string>(AI_USAGE_FEATURES);
    return {
      totals,
      daily: days,
      byFeature: byFeature
        .filter(f => known.has(f.feature))
        .map(f => ({ ...f, feature: f.feature as AiUsageFeature }))
        .sort((a, b) => b.requests - a.requests),
      recent: recent
        .filter(r => known.has(r.feature))
        .map(r => ({ ...r, feature: r.feature as AiUsageFeature, createdAt: r.createdAt.toISOString() })),
    };
  }
}
