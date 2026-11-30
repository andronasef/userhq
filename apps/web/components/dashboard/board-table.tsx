"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ExternalLink } from "lucide-react";
import type { AdminPostRow, PostStatus } from "@userhq/types";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/status-badge";
import { PostActionsMenu } from "@/components/post/post-actions-menu";
import { DeviceBadge } from "@/components/post/device-badge";
import { BulkMergeDialog } from "@/components/dashboard/bulk-merge-dialog";
import { formatDate } from "@/lib/format";
import { postHref } from "@/lib/tenant";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n/context";
import { TranslationScope, TranslatedValue, TranslationToggle } from "@/components/post/translation";

export interface BoardTableProps {
  ws: string;
  product: string;
  boardEnabled: boolean;
  posts: AdminPostRow[];
  statuses: PostStatus[];
  categories?: { id: string; name: string }[];
}

export function BoardTable({
  ws,
  product,
  boardEnabled,
  posts,
  statuses,
  categories = [],
}: BoardTableProps): React.JSX.Element {
  const { t } = useI18n();
  const searchParams = useSearchParams();
  const searchQuery = searchParams?.get("q") ?? "";

  const [selectedNumbers, setSelectedNumbers] = React.useState<Set<number>>(
    new Set()
  );
  const [bulkMergeOpen, setBulkMergeOpen] = React.useState(false);
  const headerCheckboxRef = React.useRef<HTMLInputElement>(null);

  // Clear selection when search query changes
  React.useEffect(() => {
    setSelectedNumbers(new Set());
  }, [searchQuery]);

  // Set indeterminate state on header checkbox
  const isAllSelected =
    posts.length > 0 && selectedNumbers.size === posts.length;
  const isPartial =
    selectedNumbers.size > 0 && selectedNumbers.size < posts.length;

  React.useEffect(() => {
    if (headerCheckboxRef.current) {
      headerCheckboxRef.current.indeterminate = isPartial;
    }
  }, [isPartial]);

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedNumbers(new Set(posts.map((p) => p.number)));
    } else {
      setSelectedNumbers(new Set());
    }
  };

  const handleToggleRow = (postNumber: number, checked: boolean) => {
    setSelectedNumbers((prev) => {
      const next = new Set(prev);
      if (checked) {
        next.add(postNumber);
      } else {
        next.delete(postNumber);
      }
      return next;
    });
  };

  const selectedPosts = React.useMemo(
    () => posts.filter((p) => selectedNumbers.has(p.number)),
    [posts, selectedNumbers]
  );

  return (
    <div className="flex flex-col">
      {selectedNumbers.size >= 1 && (
        <div
          role="region"
          aria-label={t("board.selectedCount", { count: selectedNumbers.size })}
          className="flex flex-wrap items-center justify-between gap-2 p-3 mb-3 rounded-lg border border-border bg-muted/50"
        >
          <div className="text-sm font-medium text-foreground">
            {t("board.selectedCount", { count: selectedNumbers.size })}
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={selectedNumbers.size < 2}
              title={
                selectedNumbers.size < 2
                  ? t("board.mergeSelectedTooltip")
                  : undefined
              }
              onClick={() => setBulkMergeOpen(true)}
            >
              {t("board.mergeSelected")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSelectedNumbers(new Set())}
            >
              {t("board.clearSelection")}
            </Button>
          </div>
        </div>
      )}

      <div className="rounded-lg border border-border overflow-x-auto">
        <Table>
          <THead>
            <TR>
              <TH className="w-10 px-3">
                <input
                  type="checkbox"
                  ref={headerCheckboxRef}
                  aria-label={t("board.selectAll")}
                  checked={isAllSelected}
                  onChange={(e) => handleSelectAll(e.target.checked)}
                  className="size-4 accent-foreground cursor-pointer align-middle"
                />
              </TH>
              <TH>{t("board.colPost")}</TH>
              <TH className="hidden sm:table-cell">{t("board.colCategory")}</TH>
              <TH className="hidden sm:table-cell">{t("board.colStatus")}</TH>
              <TH className="hidden sm:table-cell text-right">{t("board.colVotes")}</TH>
              <TH className="hidden sm:table-cell text-right">{t("board.colComments")}</TH>
              <TH className="hidden sm:table-cell">{t("board.colCreated")}</TH>
              <TH className="w-12 text-right">
                <span className="sr-only">{t("board.colActions")}</span>
              </TH>
            </TR>
          </THead>
          <TBody>
            {posts.map((post) => {
              const isSelected = selectedNumbers.has(post.number);
              return (
                <TR
                  key={post.number}
                  className={cn(isSelected && "bg-muted")}
                >
                  <TD className="w-10 px-3">
                    <input
                      type="checkbox"
                      aria-label={t("board.selectPostNamed", { title: post.title })}
                      checked={isSelected}
                      onChange={(e) =>
                        handleToggleRow(post.number, e.target.checked)
                      }
                      className="size-4 accent-foreground cursor-pointer align-middle"
                    />
                  </TD>
                  <TD>
                    <TranslationScope sourceLocale={post.sourceLocale} translationLocale={post.translation?.locale ?? null}>
                    <div className="flex items-center gap-2 max-w-[calc(100vw-11rem)] sm:max-w-md">
                      <Link
                        href={`/dashboard/${encodeURIComponent(ws)}/${encodeURIComponent(product)}/board/${post.number}`}
                        dir="auto"
                        className="text-sm font-semibold text-foreground hover:underline truncate"
                        title={post.title}
                      >
                        <TranslatedValue original={post.title} translated={post.translation?.title} />
                      </Link>
                      {boardEnabled && (
                        <a
                          href={postHref(ws, product, post.number, post.slug)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-muted-foreground hover:text-foreground shrink-0 transition-colors"
                          title={t("board.viewOnPortal")}
                          aria-label={t("board.viewOnPortal")}
                        >
                          <ExternalLink className="size-3.5" aria-hidden="true" />
                        </a>
                      )}
                      {post.deviceInfo && (
                        <DeviceBadge deviceInfo={post.deviceInfo} />
                      )}
                    </div>
                    <TranslationToggle />
                    </TranslationScope>
                    <div className="mt-1 flex items-center gap-2 text-xs tabular-nums text-muted-foreground sm:hidden">
                      <StatusBadge name={post.status.name} color={post.status.color} />
                      <span aria-label={t("board.colVotes")}>▲ {post.voteCount}</span>
                    </div>
                  </TD>
                  <TD className="hidden sm:table-cell text-sm text-muted-foreground">
                    {post.category?.name ?? "—"}
                  </TD>
                  <TD className="hidden sm:table-cell">
                    <StatusBadge
                      name={post.status.name}
                      color={post.status.color}
                    />
                  </TD>
                  <TD className="hidden sm:table-cell text-right tabular-nums text-sm text-foreground">
                    {post.voteCount}
                  </TD>
                  <TD className="hidden sm:table-cell text-right tabular-nums text-sm text-foreground">
                    {post.commentCount}
                  </TD>
                  <TD className="hidden sm:table-cell text-sm text-muted-foreground whitespace-nowrap">
                    {formatDate(post.createdAt)}
                  </TD>
                  <TD className="text-right">
                    <PostActionsMenu
                      ws={ws}
                      product={product}
                      boardEnabled={boardEnabled}
                      post={{
                        number: post.number,
                        slug: post.slug,
                        title: post.title,
                        description: null,
                        voteCount: post.voteCount,
                        createdAt: post.createdAt,
                        editedAt: null,
                        version: 1,
                        status: post.status,
                        category: post.category,
                        author: {
                          name: null,
                          image: null,
                          isAdmin: false,
                          deleted: false,
                        },
                        sourceLocale: post.sourceLocale,
                        translation: null,
                      }}
                      statuses={statuses}
                      categories={categories}
                      adminView={true}
                      viewer={{
                        signedIn: true,
                        voted: false,
                        isAuthor: false,
                        isAdmin: true,
                        inConversation: false,
                        muted: false,
                        commentEmailsOn: false,
                        canEdit: true,
                        canDelete: true,
                        aiReplies: false,
                        enabledLocales: null,
                      }}
                      variant="dashboard"
                      triggerIconOnly={true}
                    />
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      </div>

      <BulkMergeDialog
        open={bulkMergeOpen}
        onOpenChange={setBulkMergeOpen}
        ws={ws}
        product={product}
        posts={selectedPosts}
        onSuccess={() => setSelectedNumbers(new Set())}
      />
    </div>
  );
}
