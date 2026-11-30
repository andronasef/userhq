import { BadgesModule } from "../badges/badges.module.js";
import { AttributionBindInterceptor } from "../badges/attribution-bind.interceptor.js";
import { Module } from "@nestjs/common";
import { CategoriesController } from "./categories.controller.js";
import { PortalPostsController } from "./portal-posts.controller.js";
import { PortalVotesController } from "./portal-votes.controller.js";
import { PortalCommentsController } from "./portal-comments.controller.js";
import { PortalMutesController } from "./portal-mutes.controller.js";
import { AdminPostsController } from "./admin-posts.controller.js";
import { AdminCommentsController } from "./admin-comments.controller.js";
import { WorkspaceFeedbackController } from "./workspace-feedback.controller.js";
import { PostsService } from "./posts.service.js";
import { VotesService } from "./votes.service.js";
import { CommentsService } from "./comments.service.js";
import { ModerationService } from "./moderation.service.js";
import { WorkspaceFeedbackService } from "./workspace-feedback.service.js";
import { UserThrottlerGuard } from "./throttle.js";
import { PortalGuard } from "../portal/portal.guard.js";
import { TenantGuard } from "../tenancy/tenant.guard.js";
import { NotificationsModule } from "../notifications/notifications.module.js";
import { PushModule } from "../push/push.module.js";
import { AiModule } from "../ai/ai.module.js";

@Module({
  imports: [NotificationsModule, PushModule, BadgesModule, AiModule],
  controllers: [
    PortalPostsController,
    PortalVotesController,
    PortalMutesController,
    PortalCommentsController,
    AdminPostsController,
    AdminCommentsController,
    WorkspaceFeedbackController,
    CategoriesController,
  ],
  providers: [
    AttributionBindInterceptor,
    PostsService,
    VotesService,
    CommentsService,
    ModerationService,
    WorkspaceFeedbackService,
    UserThrottlerGuard,
    PortalGuard,
    TenantGuard,
  ],
  exports: [
    PostsService,
    VotesService,
    CommentsService,
    ModerationService,
    WorkspaceFeedbackService,
    UserThrottlerGuard,
  ],
})
export class FeedbackModule {}
