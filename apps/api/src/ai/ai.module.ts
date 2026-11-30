import { Module } from "@nestjs/common";
import { AiProviderClient } from "./provider-client.js";
import { AiTranslationService } from "./translation.service.js";
import { AiQueueService } from "./queue.service.js";

// DB, ENV and OutboundHttp come from the global AppModule.
@Module({
  providers: [AiProviderClient, AiTranslationService, AiQueueService],
  exports: [AiProviderClient, AiTranslationService, AiQueueService],
})
export class AiModule {}
