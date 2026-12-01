import { pgTable, uuid, text, timestamp, integer, index } from "drizzle-orm/pg-core";
import { products, workspaces } from "./tenancy.js";

// An ordered list of OpenAI-compatible providers per workspace, at most AI_MAX_PROVIDERS; position 0 is the primary
// and the rest are tried in order when it fails. The API key is AES-256-GCM encrypted (AAD = workspaceId); only the
// last 4 characters are stored in clear so the UI can mask without decrypting. No unique (workspace_id, position):
// a non-deferrable unique constraint breaks swaps and renumbering, so mutations serialize on a workspace row lock.
export const workspaceAiProviders = pgTable(
  "workspace_ai_providers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    baseUrl: text("base_url").notNull(),
    model: text("model").notNull(),
    apiKeyCiphertext: text("api_key_ciphertext").notNull(),
    apiKeyLast4: text("api_key_last4").notNull(),
    lastTestedAt: timestamp("last_tested_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  t => [index("workspace_ai_providers_workspace_id_position_idx").on(t.workspaceId, t.position)],
);

// One row per AI operation (a translation job attempt, an assist call, a connection test) for the usage dashboard.
// Never holds content or keys: outcome code, token counts and timing only. Pruned after 30 days by the sweep.
export const aiUsageEvents = pgTable(
  "ai_usage_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    productId: uuid("product_id").references(() => products.id, { onDelete: "set null" }),
    feature: text("feature").notNull(),
    outcome: text("outcome").notNull(),
    model: text("model").notNull(),
    // Host of the provider this attempt used (never a path or key); null on rows from before failover.
    provider: text("provider"),
    promptTokens: integer("prompt_tokens").notNull().default(0),
    completionTokens: integer("completion_tokens").notNull().default(0),
    durationMs: integer("duration_ms").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  t => [index("ai_usage_events_workspace_id_created_at_idx").on(t.workspaceId, t.createdAt)],
);
