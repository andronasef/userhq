"use client";

import * as React from "react";
import Link from "next/link";
import { useAnalyticsRouter as useRouter } from "@/lib/analytics-navigation";
import { ArrowLeft, ExternalLink, Mail, MapPin } from "lucide-react";
import { toast } from "sonner";
import type {
  AdminPostDetail,
  PostViewer,
  TimelineItem,
  PostStatus,
} from "@userhq/types";
import { postHref } from "@/lib/tenant";
import { HiddenModuleNotice } from "@/components/dashboard/hidden-module-notice";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { VoterList } from "@/components/post/voter-list";
import { PostTimeline } from "@/components/post/post-timeline";
import { PostActionsMenu } from "@/components/post/post-actions-menu";
import { StatusChangeDialog } from "@/components/post/status-change-dialog";
import { LinkedRoadmapBanner } from "@/components/post/linked-roadmap-banner";
import { DeviceBadge } from "@/components/post/device-badge";
import {
  TranslationScope,
  TranslatedValue,
  TranslationToggle,
  SourceLocaleNotice,
} from "@/components/post/translation";
import { formatDate } from "@/lib/format";
import { apiFetch } from "@/lib/api-client";
import { useI18n } from "@/lib/i18n/context";

export interface PostDetailViewProps {
  ws: string;
  product: string;
  boardEnabled: boolean;
  post: Extract<AdminPostDetail, { kind: "post" }>["post"];
  initialDeleted: boolean;
  viewer: PostViewer;
  timeline: TimelineItem[];
  statuses: PostStatus[];
  categories: { id: string; name: string }[];
}

export function PostDetailView({
  ws,
  product,
  post,
  boardEnabled,
  initialDeleted,
  viewer,
  timeline,
  statuses,
  categories,
}: PostDetailViewProps): React.JSX.Element {
  const { t } = useI18n();
  const router = useRouter();
  const [deleted, setDeleted] = React.useState(initialDeleted);
  const [restoring, setRestoring] = React.useState(false);
  const [statusDialogOpen, setStatusDialogOpen] = React.useState(false);

  const handleRestorePost = async () => {
    setRestoring(true);
    try {
      await apiFetch(
        `/api/v1/workspaces/${encodeURIComponent(ws)}/products/${encodeURIComponent(product)}/posts/${post.number}/restore`,
        { method: "POST" }
      );
      toast.success(t("deletedItems.postRestored"));
      setDeleted(false);
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t("deletedItems.failedToRestorePost")
      );
    } finally {
      setRestoring(false);
    }
  };

  const isStatusLocked = Boolean(post.roadmapItem);

  const authorName = post.author.deleted
    ? "Deleted user"
    : (post.author.name ?? "Anonymous");

  return (
    <TranslationScope
      sourceLocale={post.sourceLocale}
      translationLocale={post.translation?.locale ?? null}
    >
    <div className="max-w-3xl flex flex-col gap-8">
      <div>
        <Button
          variant="ghost"
          size="sm"
          asChild
          className="-ml-3 w-fit text-muted-foreground hover:text-foreground"
        >
          <Link
            href={`/dashboard/${encodeURIComponent(ws)}/${encodeURIComponent(product)}/board`}
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>{t("postDetail.backToBoard")}</span>
          </Link>
        </Button>
      </div>

      {deleted && (
        <Alert
          variant="neutral"
          className="flex items-center justify-between gap-4"
        >
          <div className="flex-1 min-w-0">
            <span>{t("postDetail.deletedNotice")}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={handleRestorePost}
            disabled={restoring}
          >
            {restoring ? t("deletedItems.restoring") : t("postDetail.restorePost")}
          </Button>
        </Alert>
      )}

      {post.roadmapItem && (
        <LinkedRoadmapBanner
          ws={ws}
          product={product}
          roadmapItem={post.roadmapItem}
          statusName={post.status.name}
          statusColor={post.status.color}
          variant="admin"
        />
      )}

      <PageHeader
        title={
          <span dir="auto">
            <TranslatedValue
              original={post.title}
              translated={post.translation?.title}
            />
          </span>
        }
        description={`#${post.number} · Posted by ${authorName} on ${formatDate(post.createdAt)}`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {boardEnabled && (
              <Button
                variant="outline"
                size="sm"
                asChild
                className="h-9 gap-1.5"
              >
                <a
                  href={postHref(ws, product, post.number, post.slug)}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={t("posts.openPublicPortalPost")}
                >
                  <span>{t("board.viewPortal")}</span>
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                </a>
              </Button>
            )}
            <Button
              variant="outline"
              onClick={() => setStatusDialogOpen(true)}
              disabled={isStatusLocked}
              title={isStatusLocked ? t("posts.statusLockedHelp") : undefined}
            >
              {t("postDetail.changeStatus")}
            </Button>
            <PostActionsMenu
              ws={ws}
              product={product}
              boardEnabled={boardEnabled}
              post={post}
              statuses={statuses}
              categories={categories}
              adminView={true}
              viewer={viewer}
              variant="dashboard"
            />
          </div>
        }
      />

      {!boardEnabled && <HiddenModuleNotice ws={ws} product={product} module="board" />}

      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge name={post.status.name} color={post.status.color} />
        {post.category && (
          <Badge variant="neutral">{post.category.name}</Badge>
        )}
        {post.editedAt && (
          <span className="text-sm text-muted-foreground">{t("posts.editedSuffix")}</span>
        )}
        {post.deviceInfo && (
          <DeviceBadge deviceInfo={post.deviceInfo} />
        )}
        {!post.author.deleted && post.author.email && (
          <a
            href={`mailto:${post.author.email}`}
            className="inline-flex min-w-0 max-w-full items-center gap-1 hover:underline text-muted-foreground hover:text-foreground font-mono text-[11px] transition-colors"
            title={t("workspace.emailAuthorHint", { email: post.author.email })}
          >
            <Mail className="size-3 shrink-0" aria-hidden="true" />
            <span className="break-all">{post.author.email}</span>
          </a>
        )}
        {!post.author.deleted && post.author.location && (post.author.location.country || post.author.location.city) && (
          <span
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-muted text-muted-foreground text-[11px]"
            title={[post.author.location.city, post.author.location.country].filter(Boolean).join(", ")}
          >
            <MapPin className="size-3 shrink-0 text-muted-foreground/80" aria-hidden="true" />
            <span>{post.author.location.country ?? post.author.location.city}</span>
          </span>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <TranslationToggle className="mt-0" />
          <SourceLocaleNotice
            sourceLocale={post.sourceLocale}
            enabledLocales={viewer.enabledLocales}
          />
        </div>
        {post.description && (
          <div className="text-base text-foreground">
            <TranslatedValue
              plain
              original={post.description}
              translated={post.translation?.description}
            />
          </div>
        )}
      </div>

      <section
        aria-labelledby="voters-heading"
        className="flex flex-col gap-4 border-t border-border pt-8"
      >
        <h2
          id="voters-heading"
          className="text-base font-semibold text-foreground"
        >
          {t("postDetail.votersTitle")} ({post.voteCount})
        </h2>
        <VoterList ws={ws} product={product} postNumber={post.number} />
      </section>

      <section
        aria-labelledby="comments-heading"
        className="border-t border-border pt-8 flex flex-col gap-6"
      >
        <h2
          id="comments-heading"
          className="text-base font-semibold text-foreground"
        >
          {t("ui.commentsHeading")}
        </h2>
        <PostTimeline
          ws={ws}
          product={product}
          variant="dashboard"
          postNumber={post.number}
          postSlug={post.slug}
          initialTimeline={timeline}
          signedIn={viewer.signedIn}
          viewerIsAdmin={viewer.isAdmin}
          enabledLocales={viewer.enabledLocales}
          aiReplies={viewer.aiReplies}
        />
      </section>

      <StatusChangeDialog
        open={statusDialogOpen}
        onOpenChange={setStatusDialogOpen}
        ws={ws}
        product={product}
        postNumber={post.number}
        currentStatusId={post.status.id}
        version={post.version}
        statuses={statuses}
      />
    </div>
    </TranslationScope>
  );
}
