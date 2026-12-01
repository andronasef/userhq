ALTER TABLE "workspace_ai_providers" DROP CONSTRAINT "workspace_ai_providers_pkey";--> statement-breakpoint
ALTER TABLE "workspace_ai_providers" ADD COLUMN "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace_ai_providers" ADD COLUMN "position" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_usage_events" ADD COLUMN "provider" text;--> statement-breakpoint
CREATE INDEX "workspace_ai_providers_workspace_id_position_idx" ON "workspace_ai_providers" USING btree ("workspace_id","position");
