import {
  Body,
  Controller,
  HttpCode,
  Post,
  SerializeOptions,
  StandardSchemaSerializerInterceptor,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import {
  AiEntryTranslateInputSchema,
  AiEntryTranslateResultSchema,
  AiReplyInputSchema,
  AiReplyResultSchema,
  type AiEntryTranslateInput,
  type AiEntryTranslateResult,
  type AiReplyInput,
  type AiReplyResult,
} from "@userhq/types";
import { ApiException } from "../common/api-error.filter.js";
import { TenantGuard, type Tenant } from "../tenancy/tenant.guard.js";
import { CurrentTenant } from "../tenancy/current-tenant.decorator.js";
import { UserThrottlerGuard } from "../feedback/throttle.js";
import { AiAssistService } from "./ai-assist.service.js";

const productOf = (tenant: Tenant): string => {
  if (!tenant.productId) throw new ApiException("not_found", 404, "Not found.");
  return tenant.productId;
};

// Deliberately no @RequireScopes: unscoped handlers are session-only, so an API key cannot spend the provider credit.
@Controller("workspaces/:ws/products/:product/ai")
@UseGuards(TenantGuard)
@UseInterceptors(StandardSchemaSerializerInterceptor)
export class AiAssistController {
  constructor(private readonly assist: AiAssistService) {}

  @Post("reply")
  @HttpCode(200)
  @UseGuards(UserThrottlerGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @SerializeOptions({ schema: AiReplyResultSchema })
  reply(@CurrentTenant() tenant: Tenant, @Body({ schema: AiReplyInputSchema }) input: AiReplyInput): Promise<AiReplyResult> {
    return this.assist.draftReply(tenant.workspaceId, productOf(tenant), input);
  }

  @Post("translate-entry")
  @HttpCode(200)
  @UseGuards(UserThrottlerGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @SerializeOptions({ schema: AiEntryTranslateResultSchema })
  translateEntry(
    @CurrentTenant() tenant: Tenant,
    @Body({ schema: AiEntryTranslateInputSchema }) input: AiEntryTranslateInput,
  ): Promise<AiEntryTranslateResult> {
    return this.assist.translateEntry(tenant.workspaceId, productOf(tenant), input);
  }
}
