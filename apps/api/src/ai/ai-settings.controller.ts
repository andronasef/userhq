import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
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
  AiTestConnectionResultSchema,
  UpdateAiProviderInputSchema,
  type AiProviderSettings,
  type AiTestConnectionResult,
  type UpdateAiProviderInput,
} from "@userhq/types";
import { TenantGuard, type Tenant } from "../tenancy/tenant.guard.js";
import { CurrentTenant } from "../tenancy/current-tenant.decorator.js";
import { UserThrottlerGuard } from "../feedback/throttle.js";
import { AiProviderService } from "./ai-provider.service.js";
import { AiUsageService } from "./usage.service.js";

// Deliberately no @RequireScopes anywhere: unscoped handlers are session-only, so no API key can read or replace the AI key.
@Controller("workspaces/:ws/ai")
@UseGuards(TenantGuard)
@UseInterceptors(StandardSchemaSerializerInterceptor)
export class AiSettingsController {
  constructor(
    private readonly ai: AiProviderService,
    private readonly usage: AiUsageService,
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

  @Put()
  @UseGuards(UserThrottlerGuard)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @SerializeOptions({ schema: AiProviderSettingsSchema })
  save(
    @CurrentTenant() tenant: Tenant,
    @Body({ schema: UpdateAiProviderInputSchema }) input: UpdateAiProviderInput,
  ): Promise<AiProviderSettings> {
    return this.ai.saveSettings(tenant.workspaceId, input);
  }

  @Delete()
  @HttpCode(204)
  async remove(@CurrentTenant() tenant: Tenant): Promise<void> {
    await this.ai.removeSettings(tenant.workspaceId);
  }

  @Post("test")
  @HttpCode(200)
  @UseGuards(UserThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @SerializeOptions({ schema: AiTestConnectionResultSchema })
  test(@CurrentTenant() tenant: Tenant): Promise<AiTestConnectionResult> {
    return this.ai.testConnection(tenant.workspaceId);
  }
}
