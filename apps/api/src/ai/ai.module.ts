import { Module } from "@nestjs/common";
import { AiProviderClient } from "./provider-client.js";
import { AiTranslationService } from "./translation.service.js";
import { AiQueueService } from "./queue.service.js";
import { AiProviderService } from "./ai-provider.service.js";
import { TenantGuard } from "../tenancy/tenant.guard.js";
import { AiSettingsController } from "./ai-settings.controller.js";
import { AiAssistController } from "./ai-assist.controller.js";
import { AiAssistService } from "./ai-assist.service.js";
import { AiUsageService } from "./usage.service.js";

// DB, ENV and OutboundHttp come from the global AppModule.
@Module({
  controllers: [AiSettingsController, AiAssistController],
  providers: [TenantGuard, AiProviderClient, AiProviderService, AiAssistService, AiTranslationService, AiQueueService, AiUsageService],
  exports: [AiProviderClient, AiProviderService, AiTranslationService, AiQueueService],
})
export class AiModule {}
