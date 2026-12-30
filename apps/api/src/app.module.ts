import {
  Module,
  type DynamicModule,
  type OnApplicationShutdown,
  Injectable,
  Inject,
} from "@nestjs/common";
import { APP_GUARD, APP_FILTER, APP_PIPE, APP_INTERCEPTOR } from "@nestjs/core";
import { AnalyticsInterceptor } from "./analytics/analytics.interceptor.js";
import type { NestExpressApplication } from "@nestjs/platform-express";
import helmet from "helmet";
import type pg from "pg";
import { ThrottlerModule } from "@nestjs/throttler";
import { AuthModule } from "@thallesp/nestjs-better-auth";
import { DB, type Db } from "@userhq/db";
import { ENV, type Env } from "./env.js";
import { AUTH, type Auth } from "./auth/auth.js";
import { HealthController } from "./health/health.controller.js";
import { MeController } from "./auth/me.controller.js";
import { SignInProvidersController } from "./auth/sign-in-providers.controller.js";
import { OriginGuard, SessionGuard } from "./auth/guards.js";
import { ApiErrorFilter } from "./common/api-error.filter.js";
import { validationPipe } from "./common/validation.js";

import { UploadsModule } from "./uploads/uploads.module.js";
import { PortalModule } from "./portal/portal.module.js";
import { WorkspacesModule } from "./workspaces/workspaces.module.js";
import { InvitesModule } from "./invites/invites.module.js";
import { PlatformModule } from "./platform/platform.module.js";
import { ProductsModule } from "./products/products.module.js";
import { FeedbackModule } from "./feedback/feedback.module.js";
import { EmailModule } from "./email/email.module.js";
import { AccountModule } from "./account/account.module.js";
import { RoadmapModule } from "./roadmap/roadmap.module.js";
import { NotificationsModule } from "./notifications/notifications.module.js";
import { ChangelogModule } from "./changelog/changelog.module.js";
import { FaqModule } from "./faq/faq.module.js";
import { ApiKeysModule } from "./api-keys/api-keys.module.js";
import { apiKeyToken } from "./api-keys/authorization.js";
import { ApiKeyRateLimitGuard } from "./api-keys/api-key-rate-limit.guard.js";
import { ExportModule } from "./export/export.module.js";
import { WebhooksModule } from "./webhooks/webhooks.module.js";
import { PushModule } from "./push/push.module.js";
import { BadgesModule } from "./badges/badges.module.js";
import {
  PostgresThrottlerStorage,
  RateLimitSweeper,
} from "./common/postgres-throttler-storage.js";
import {
  OutboundHttp,
  OUTBOUND_NETWORK,
  systemOutboundNetwork,
} from "./common/outbound-http.js";

const DB_POOL = Symbol.for("@userhq/api/db-pool");

@Injectable()
export class DbLifecycleService implements OnApplicationShutdown {
  constructor(@Inject(DB_POOL) private readonly pool: pg.Pool) {}

  async onApplicationShutdown() {
    await this.pool.end();
  }
}

@Module({})
export class AppModule {
  static register(deps: {
    env: Env;
    db: Db;
    pool: pg.Pool;
    auth: Auth;
  }): DynamicModule {
    const throttlerStorage = new PostgresThrottlerStorage(deps.pool);
    return {
      module: AppModule,
      global: true,
      imports: [
        AuthModule.forRoot({
          auth: deps.auth,
          disableGlobalAuthGuard: true,
          // Auth's trustedOrigins (Apple's callback) must not become API-wide CORS.
          disableTrustedOriginsCors: true,
          middleware: (req, res, next) => {
            // Better Auth runs before Nest guards; keys must never fall back
            // to a human cookie on these session-only endpoints.
            if (apiKeyToken(req.headers.authorization) !== null) {
              res
                .status(403)
                .json({
                  code: "api_key_route_forbidden",
                  message: "API keys cannot access this route.",
                });
              return;
            }
            next();
          },
          bodyParser: {
            json: { limit: "100kb" },
          },
        }),
        ThrottlerModule.forRoot({
          throttlers: [{ name: "default", ttl: 60_000, limit: 60 }],
          storage: throttlerStorage,
        }),
        UploadsModule,
        PortalModule,
        WorkspacesModule,
        InvitesModule,
        PlatformModule,
        ProductsModule,
        FeedbackModule,
        EmailModule,
        AccountModule,
        RoadmapModule,
        NotificationsModule,
        ChangelogModule,
        FaqModule,
        ApiKeysModule,
        ExportModule,
        WebhooksModule,
        PushModule,
        BadgesModule,
      ],
      controllers: [HealthController, MeController, SignInProvidersController],
      providers: [
        { provide: APP_INTERCEPTOR, useClass: AnalyticsInterceptor },
        { provide: OUTBOUND_NETWORK, useValue: systemOutboundNetwork },
        OutboundHttp,
        {
          provide: ENV,
          useValue: deps.env,
        },
        {
          provide: DB,
          useValue: deps.db,
        },
        {
          provide: DB_POOL,
          useValue: deps.pool,
        },
        {
          provide: AUTH,
          useValue: deps.auth,
        },
        DbLifecycleService,
        { provide: PostgresThrottlerStorage, useValue: throttlerStorage },
        RateLimitSweeper,
        {
          provide: APP_GUARD,
          useClass: OriginGuard,
        },
        {
          provide: APP_GUARD,
          useClass: SessionGuard,
        },
        {
          // After SessionGuard: req.apiKey is only set once the key is validated.
          provide: APP_GUARD,
          useClass: ApiKeyRateLimitGuard,
        },
        {
          provide: APP_PIPE,
          useValue: validationPipe,
        },
        {
          provide: APP_FILTER,
          useClass: ApiErrorFilter,
        },
      ],
      exports: [ENV, DB, AUTH, OutboundHttp],
    };
  }
}

export function configureApp(app: NestExpressApplication, env: Env): void {
  app.setGlobalPrefix("api/v1");
  app.set("trust proxy", 1);
  app.use(helmet());
  app.enableShutdownHooks();

  app.useStaticAssets(env.UPLOAD_DIR, {
    prefix: "/uploads",
    immutable: true,
    maxAge: "365d",
    index: false,
    redirect: false,
    dotfiles: "deny",
    fallthrough: false,
    setHeaders: (res: any) => {
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Content-Security-Policy", "default-src 'none'");
      res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    },
  });
}
