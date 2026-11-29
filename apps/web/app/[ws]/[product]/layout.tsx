import * as React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPortalProduct, getMe, publicOrigin } from "../../../lib/api-server";
import { portalDescription, portalTabs } from "../../../lib/portal-features";
import { portalHref } from "../../../lib/tenant";
import { accentStyle } from "../../../lib/accent";
import { isDevUploadEnabled } from "../../../lib/dev-flags";
import { PortalFrame } from "../../../components/portal/portal-frame";
import { AppShell } from "../../../components/app-shell";
import { StatePage } from "../../../components/state-page";
import { Button } from "../../../components/ui/button";
import { UserMenu, SignInButton } from "../../../components/user-menu";
import { SessionKeepAlive } from "../../../components/session-keepalive";
import { PortalLocaleScope } from "../../../components/portal/portal-locale-scope";
import { PortalTabs } from "../../../components/portal/portal-tabs";
import { NotificationBell } from "../../../components/notifications/notification-bell";
import { PushPrompt } from "../../../components/push-prompt";
import { AppToaster } from "../../../components/ui/toaster";
import { ProjectContextTracker } from "../../../components/portal/project-context-tracker";
import { PortalBadgeAttribution } from "../../../components/portal/portal-badge-attribution";
import { getRequestLocale, getDictionary } from "../../../lib/i18n/server";

interface PortalLayoutProps {
  children: React.ReactNode;
  params: Promise<{ ws: string; product: string }>;
}

export async function generateMetadata({
  params,
}: PortalLayoutProps): Promise<Metadata> {
  const { ws, product } = await params;
  const result = await getPortalProduct(ws, product);
  if (!result.ok) {
    if (result.status === 403 && result.code === "workspace_suspended") {
      return {
        title: "Workspace unavailable · UserHQ",
      };
    }
    return {
      title: "Not Found",
    };
  }

  const { product: p, workspace } = result.data;
  const origin = await publicOrigin();
  const title = `${p.name} · ${workspace.name}`;
  const description =
    p.tagline ?? portalDescription(p.name, workspace.name, p.features);

  const meta: Metadata = {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
      siteName: workspace.name,
      images: p.logoUrl
        ? [
            {
              url: p.logoUrl.startsWith("http")
                ? p.logoUrl
                : `${origin}${p.logoUrl}`,
            },
          ]
        : undefined,
    },
    twitter: {
      card: "summary",
      title,
      description,
      images: p.logoUrl
        ? [p.logoUrl.startsWith("http") ? p.logoUrl : `${origin}${p.logoUrl}`]
        : undefined,
    },
  };

  if (p.logoUrl) {
    meta.icons = {
      icon: [
        {
          url: p.logoUrl.startsWith("http")
            ? p.logoUrl
            : `${origin}${p.logoUrl}`,
          type: "image/webp",
        },
      ],
    };
  }

  return meta;
}

export default async function PortalLayout({
  children,
  params,
}: PortalLayoutProps): Promise<React.JSX.Element> {
  const { ws, product } = await params;
  const [result, me, locale] = await Promise.all([
    getPortalProduct(ws, product),
    getMe(),
    getRequestLocale(),
  ]);
  const dict = getDictionary(locale);

  const devUploadEnabled = isDevUploadEnabled();

  if (!result.ok) {
    if (result.status === 403 && result.code === "workspace_suspended") {
      return (
        <AppShell>
          <StatePage
            title={dict.portal.unavailableTitle}
            body={dict.portal.unavailableBody}
            actions={
              <Button variant="outline" asChild>
                <Link href="/">{dict.portal.goToUserHQ}</Link>
              </Button>
            }
          />
        </AppShell>
      );
    }
    notFound();
  }

  const { workspace, product: p } = result.data;
  const productAccentStyle = accentStyle(
    p.accentColor,
    p.accentTextColor,
  ) as React.CSSProperties;

  const isWorkspaceOwner =
    me.isPlatformOwner ||
    me.workspaces.some((w) => w.slug === ws && w.role === "owner");

  const right = me.user ? (
    <div className="flex items-center gap-2">
      <NotificationBell />
      <UserMenu
        user={me.user}
        devUploadEnabled={devUploadEnabled}
        hasWorkspaces={me.workspaces.length > 0}
        isPlatformOwner={me.isPlatformOwner}
        isWorkspaceOwner={isWorkspaceOwner}
      />
      <SessionKeepAlive />
      <PushPrompt audience="member" />
    </div>
  ) : (
    <React.Suspense fallback={null}>
      <SignInButton />
    </React.Suspense>
  );

  return (
    <PortalFrame
      homeHref={portalHref(ws, product)}
      name={p.name}
      logoUrl={p.logoUrl}
      tagline={p.tagline}
      websiteUrl={p.websiteUrl}
      companyName={workspace.name}
      accentStyle={productAccentStyle}
      right={right}
      tabs={
        portalTabs(ws, product, p.features, Boolean(me.user)).length >= 2 ? (
          <PortalTabs
            ws={ws}
            product={product}
            hasUser={Boolean(me.user)}
            features={p.features}
          />
        ) : undefined
      }
    >
      <ProjectContextTracker
        name={p.name}
        logoUrl={p.logoUrl}
        accentColor={p.accentColor}
        wsName={workspace.name}
        href={portalHref(ws, product)}
      />
      <PortalLocaleScope locales={p.locales} />
      {result.analyticsContext && (
        <span
          hidden
          data-userhq-analytics-workspace={result.analyticsContext.workspace_id}
          data-userhq-analytics-product={result.analyticsContext.product_id}
        />
      )}

      <PortalBadgeAttribution ws={ws} product={product} />
      <AppToaster />
      {children}
    </PortalFrame>
  );
}
