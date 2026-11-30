import * as React from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getWorkspace, getWorkspaceAi, getWorkspaceAiUsage } from "../../../../../lib/api-server";
import { PageHeader } from "../../../../../components/page-header";
import { TabNav } from "../../../../../components/tab-nav";
import { AiProviderForm } from "../../../../../components/ai/ai-provider-form";
import { AiUsageDashboard } from "../../../../../components/ai/ai-usage-dashboard";
import { getRequestLocale, getDictionary } from "../../../../../lib/i18n/server";

interface WorkspaceAiPageProps {
  params: Promise<{ ws: string }>;
}

export async function generateMetadata(): Promise<Metadata> {
  const dict = getDictionary(await getRequestLocale());
  return { title: dict.ai.pageTitle };
}

export default async function WorkspaceAiPage({
  params,
}: WorkspaceAiPageProps): Promise<React.JSX.Element | null> {
  const { ws } = await params;
  const dict = getDictionary(await getRequestLocale());
  const [wsResult, aiResult, usageResult] = await Promise.all([
    getWorkspace(ws),
    getWorkspaceAi(ws),
    getWorkspaceAiUsage(ws),
  ]);

  if (!wsResult.ok) {
    if (wsResult.status === 403 && wsResult.code === "workspace_suspended") {
      return null;
    }
    notFound();
  }
  if (!aiResult.ok) notFound();

  return (
    <div className="max-w-4xl">
      <PageHeader title={dict.settings.title} description={dict.ai.pageDesc} />
      <TabNav
        tabs={[
          { label: dict.settings.tabGeneral, href: `/dashboard/${ws}/settings` },
          { label: dict.settings.tabApiKeys, href: `/dashboard/${ws}/settings/api-keys` },
          { label: dict.settings.tabWebhooks, href: `/dashboard/${ws}/settings/webhooks` },
          { label: dict.settings.tabAi, href: `/dashboard/${ws}/settings/ai` },
        ]}
        activeHref={`/dashboard/${ws}/settings/ai`}
        className="mb-8"
      />
      <AiProviderForm ws={ws} initial={aiResult.data} />
      {usageResult.ok && <AiUsageDashboard usage={usageResult.data} />}
    </div>
  );
}
