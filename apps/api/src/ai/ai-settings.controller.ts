import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  SerializeOptions,
  StandardSchemaSerializerInterceptor,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import {
  AiProviderSettingsSchema,
  AiUsageSchema,
  type AiUsage,
  AiSweepResultSchema,
  AiTestConnectionResultSchema,
  MoveAiProviderInputSchema,
  UpdateAiProviderInputSchema,
  type AiProviderSettings,
  type AiSweepResult,
  type AiTestConnectionResult,
  type MoveAiProviderInput,
  type UpdateAiProviderInput,
} from "@userhq/types";
import { z } from "zod";
import { TenantGuard, type Tenant } from "../tenancy/tenant.guard.js";
import { CurrentTenant } from "../tenancy/current-tenant.decorator.js";
import { UserThrottlerGuard } from "../feedback/throttle.js";
import { AiProviderService } from "./ai-provider.service.js";
import { ApiException } from "../common/api-error.filter.js";
import { AiQueueService } from "./queue.service.js";
import { AiUsageService } from "./usage.service.js";

/** A path id that is not a uuid cannot match a row: 404, like an unknown id. */
const providerId = (id: string): string => {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) throw new ApiException("not_found", 404, "Not found.");
  return parsed.data;
};

// Deliberately no @RequireScopes anywhere: unscoped handlers are session-only, so no API key can read or replace the AI key.
@Controller("workspaces/:ws/ai")
@UseGuards(TenantGuard)
@UseInterceptors(StandardSchemaSerializerInterceptor)
export class AiSettingsController {
  constructor(
    private readonly ai: AiProviderService,
    private readonly usage: AiUsageService,
    private readonly queue: AiQueueService,
  ) {}

  @Get()
  @SerializeOptions({ schema: AiProviderSettingsSchema })
  get(@CurrentTenant() tenant: Tenant): Promise<AiProviderSettings> {
    return this.ai.getSettings(tenant.workspaceId);
  }

  @Get("usage")
  @SerializeOptions({ schema: AiUsageSchema })
  getUsage(@CurrentTenant() tenant: Tenant): Promise<AiUsage> {
    return this.usage.summary(tenant.workspaceId);
  }

  @Post("providers")
  @UseGuards(UserThrottlerGuard)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @SerializeOptions({ schema: AiProviderSettingsSchema })
  add(
    @CurrentTenant() tenant: Tenant,
    @Body({ schema: UpdateAiProviderInputSchema }) input: UpdateAiProviderInput,
  ): Promise<AiProviderSettings> {
    return this.ai.addProvider(tenant.workspaceId, input);
  }

  @Put("providers/:id")
  @UseGuards(UserThrottlerGuard)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @SerializeOptions({ schema: AiProviderSettingsSchema })
  update(
    @CurrentTenant() tenant: Tenant,
    @Param("id") id: string,
    @Body({ schema: UpdateAiProviderInputSchema }) input: UpdateAiProviderInput,
  ): Promise<AiProviderSettings> {
    return this.ai.updateProvider(tenant.workspaceId, providerId(id), input);
  }

  @Delete("providers/:id")
  @SerializeOptions({ schema: AiProviderSettingsSchema })
  remove(@CurrentTenant() tenant: Tenant, @Param("id") id: string): Promise<AiProviderSettings> {
    return this.ai.removeProvider(tenant.workspaceId, providerId(id));
  }

  @Post("providers/:id/test")
  @HttpCode(200)
  @UseGuards(UserThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @SerializeOptions({ schema: AiTestConnectionResultSchema })
  test(@CurrentTenant() tenant: Tenant, @Param("id") id: string): Promise<AiTestConnectionResult> {
    return this.ai.testConnection(tenant.workspaceId, providerId(id));
  }

  @Post("providers/:id/move")
  @HttpCode(200)
  @SerializeOptions({ schema: AiProviderSettingsSchema })
  move(
    @CurrentTenant() tenant: Tenant,
    @Param("id") id: string,
    @Body({ schema: MoveAiProviderInputSchema }) input: MoveAiProviderInput,
  ): Promise<AiProviderSettings> {
    return this.ai.moveProvider(tenant.workspaceId, providerId(id), input.direction);
  }

  @Post("sweep")
  @HttpCode(200)
  @UseGuards(UserThrottlerGuard)
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @SerializeOptions({ schema: AiSweepResultSchema })
  async sweep(@CurrentTenant() tenant: Tenant): Promise<AiSweepResult> {
    if ((await this.ai.loadProviders(tenant.workspaceId)).usable.length === 0) {
      throw new ApiException("ai_not_configured", 409, "AI is not configured for this workspace.");
    }
    const found = await this.queue.sweep(undefined, tenant.workspaceId);
    return { comments: found.comment.length, posts: found.post.length };
  }
}
