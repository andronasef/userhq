import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
const { Pool, Client } = pg;
import { fileURLToPath } from "node:url";
import * as authSchema from "./schema/auth.js";
import * as uploadsSchema from "./schema/uploads.js";
import * as tenancySchema from "./schema/tenancy.js";
import * as feedbackSchema from "./schema/feedback.js";
import * as roadmapSchema from "./schema/roadmap.js";
import * as notificationsSchema from "./schema/notifications.js";
import * as changelogSchema from "./schema/changelog.js";
import * as faqSchema from "./schema/faq.js";
import * as apiKeysSchema from "./schema/api-keys.js";
import * as webhooksSchema from "./schema/webhooks.js";
import * as pushSchema from "./schema/push.js";
import * as rateLimitsSchema from "./schema/rate-limits.js";
import * as badgesSchema from "./schema/badges.js";
import * as aiSchema from "./schema/ai.js";

export const schema = {
  ...authSchema,
  ...uploadsSchema,
  ...tenancySchema,
  ...feedbackSchema,
  ...roadmapSchema,
  ...notificationsSchema,
  ...changelogSchema,
  ...faqSchema,
  ...apiKeysSchema,
  ...webhooksSchema,
  ...pushSchema,
  ...rateLimitsSchema,
  ...badgesSchema,
  ...aiSchema,
};

export * from "./schema/auth.js";
export * from "./schema/uploads.js";
export * from "./schema/tenancy.js";
export * from "./schema/feedback.js";
export * from "./schema/roadmap.js";
export * from "./schema/notifications.js";
export * from "./schema/changelog.js";
export * from "./schema/faq.js";
export * from "./schema/api-keys.js";
export * from "./schema/webhooks.js";
export * from "./schema/push.js";
export * from "./schema/rate-limits.js";
export * from "./schema/badges.js";
export * from "./schema/ai.js";

export type Db = NodePgDatabase<typeof schema>;
export const DB: unique symbol = Symbol.for("@userhq/db");

export function createDb(
  connectionString: string,
  opts?: { max?: number }
): { db: Db; pool: pg.Pool } {
  const max = opts?.max ?? 10;
  const pool = new Pool({ connectionString, max });
  const db = drizzle(pool, { schema });
  return { db, pool };
}

export const MIGRATIONS_DIR: string = fileURLToPath(
  new URL("../migrations", import.meta.url)
);
export const MIGRATION_LOCK_KEY = 727001;

export async function runMigrations(opts: {
  connectionString: string;
  migrationsFolder?: string;
}): Promise<{ appliedTotal: number }> {
  const migrationsFolder = opts.migrationsFolder ?? MIGRATIONS_DIR;
  const client = new Client({ connectionString: opts.connectionString });
  await client.connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [MIGRATION_LOCK_KEY]);
    await migrate(drizzle(client), { migrationsFolder });
    const res = await client.query<{ count: string }>(
      "SELECT count(*) FROM drizzle.__drizzle_migrations"
    );
    const appliedTotal = Number(res.rows[0]?.count ?? 0);
    return { appliedTotal };
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [MIGRATION_LOCK_KEY]).catch(() => {});
    await client.end();
  }
}
