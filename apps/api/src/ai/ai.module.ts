import { Module } from "@nestjs/common";
import { AiProviderClient } from "./provider-client.js";
import { AiTranslationService } from "./translation.service.js";
import { AiQueueService } from "./queue.service.js";
import { AiProviderService } from "./ai-provider.service.js";
import { TenantGuard } from "../tenancy/tenant.guard.js";
import { AiSettingsController } from "./ai-settings.controller.js";

// DB, ENV and OutboundHttp come from the global AppModule.
@Module({
  controllers: [AiSettingsController],
  providers: [TenantGuard, AiProviderClient, AiProviderService, AiTranslationService, AiQueueService],
  exports: [AiProviderClient, AiProviderService, AiTranslationService, AiQueueService],
})
export class AiModule {}
