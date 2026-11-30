import * as React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getPortalProduct, getPost, getMe, publicOrigin } from "@/lib/api-server";
import { parsePostRef, portalHref, postHref } from "@/lib/tenant";
import { Button } from "@/components/ui/button";
import { VoteButton } from "@/components/board/vote-button";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { AuthorLine } from "@/components/post/author-line";
import { PostTimeline } from "@/components/post/post-timeline";
import { PostActionsMenu } from "@/components/post/post-actions-menu";
import { MuteToggle } from "@/components/post/mute-toggle";
import { LinkedRoadmapBanner } from "@/components/post/linked-roadmap-banner";
import {
  TranslationScope,
  TranslatedValue,
  TranslationToggle,
  SourceLocaleNotice,
} from "@/components/post/translation";
import { getRequestLocale, getDictionary } from "@/lib/i18n/server";

interface PostPageProps {
  params: Promise<{ ws: string; product: string; ref: string }>;
}

function excerpt(text: string | null | undefined, fallback: string): string {
  if (!text) return fallback;
  const trimmed = text.trim();
  if (trimmed.length <= 160) return trimmed;
  const cut = trimmed.slice(0, 160);
  const lastSpace = cut.lastIndexOf(" ");
  if (lastSpace > 0) {
    return cut.slice(0, lastSpace);
  }
  return cut;
}

export async function generateMetadata({
  params,
}: PostPageProps): Promise<Metadata> {
  const { ws, product, ref } = await params;
  const postNumber = parsePostRef(ref);
  if (!postNumber) return {};

  const [productResult, locale] = await Promise.all([
    getPortalProduct(ws, product),
    getRequestLocale(),
  ]);
  if (!productResult.ok || !productResult.data.product.features.board) return {};
  const postResult = await getPost(ws, product, postNumber);
  if (!postResult.ok) return {};
  if (postResult.data.kind === "redirect") return {};

  const p = productResult.data.product;
  const post = postResult.data.post;
  const origin = await publicOrigin();
  const canonicalPath = postHref(ws, product, post.number, post.slug);
  const dict = getDictionary(locale);
  const fallbackDesc =
    p.tagline ?? dict.board.feedbackSubtitle.replace("{name}", p.name);

  const title = post.translation?.title ?? post.title;
  const metaDesc = excerpt(post.translation?.description ?? post.description, fallbackDesc);

  return {
    title: `${title} · ${p.name}`,
    description: metaDesc,
    openGraph: {
      title,
      description: metaDesc,
    },
    alternates: {
      canonical: `${origin}${canonicalPath}`,
    },
  };
}

export default async function PostPage({
  params,
}: PostPageProps): Promise<React.JSX.Element> {
  const { ws, product, ref } = await params;
  const postNumber = parsePostRef(ref);
  if (!postNumber) {
    notFound();
  }

  const productResult = await getPortalProduct(ws, product);
  if (!productResult.ok || !productResult.data.product.features.board) notFound();
  const [postResult, me, locale] = await Promise.all([
    getPost(ws, product, postNumber),
    getMe(),
    getRequestLocale(),
  ]);
  if (!postResult.ok) notFound();

  const dict = getDictionary(locale);

  if (postResult.data.kind === "redirect") {
    permanentRedirect(
      postHref(ws, product, postResult.data.number, postResult.data.slug)
    );
  }

  const { post, viewer, timeline } = postResult.data;
  const canonicalPath = postHref(ws, product, post.number, post.slug);
  const currentPath = `/${ws}/${product}/p/${ref}`;
  if (currentPath !== canonicalPath) {
    permanentRedirect(canonicalPath);
  }

  const adminView = me.workspaces.some((w) => w.slug === ws);

  return (
    <TranslationScope
      sourceLocale={post.sourceLocale}
      translationLocale={post.translation?.locale ?? null}
    >
    <div className="mx-auto max-w-3xl flex flex-col gap-8">
      <div>
        <Button
          variant="ghost"
          size="sm"
          asChild
          className="-ml-3 w-fit text-muted-foreground hover:text-foreground"
        >
          <Link href={portalHref(ws, product)}>
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>{dict.ui.allFeedback}</span>
          </Link>
        </Button>
      </div>

      {post.roadmapItem && (
        <LinkedRoadmapBanner
          ws={ws}
          product={product}
          roadmapItem={post.roadmapItem}
          variant="portal"
        />
      )}

      <div className="flex gap-4">
        <VoteButton
          ws={ws}
          product={product}
          number={post.number}
          title={post.translation?.title ?? post.title}
          voteCount={post.voteCount}
          voted={viewer.voted}
          signedIn={viewer.signedIn}
        />
        <div className="flex-1 min-w-0 flex flex-col gap-2">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 sm:gap-4">
            <h1
              dir="auto"
              className="text-2xl font-semibold break-words flex-1 text-foreground"
            >
              <TranslatedValue
                original={post.title}
                translated={post.translation?.title}
              />
            </h1>
            <div className="flex items-center gap-2 shrink-0">
              {viewer.signedIn && viewer.inConversation && viewer.commentEmailsOn && (
                <MuteToggle
                  ws={ws}
                  product={product}
                  postNumber={post.number}
                  initialMuted={viewer.muted}
                />
              )}
              <PostActionsMenu
                ws={ws}
                product={product}
                boardEnabled={productResult.data.product.features.board}
                post={post}
                statuses={productResult.data.statuses}
                categories={productResult.data.categories}
                adminView={adminView}
                viewer={viewer}
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge name={post.status.name} color={post.status.color} />
            {post.category && (
              <Badge variant="neutral">{post.category.name}</Badge>
            )}
            <TranslationToggle className="mt-0" />
            <SourceLocaleNotice
              sourceLocale={post.sourceLocale}
              enabledLocales={viewer.enabledLocales}
            />
          </div>
          <div className="mt-2">
            <AuthorLine
              author={post.author}
              createdAt={post.createdAt}
              editedAt={post.editedAt}
              deviceInfo={post.deviceInfo}
            />
          </div>
        </div>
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

      <section
        aria-labelledby="comments-heading"
        className="border-t border-border pt-8 flex flex-col gap-6"
      >
        <h2 id="comments-heading" className="text-xl font-semibold text-foreground">
          {dict.ui.commentsHeading}
        </h2>
        <PostTimeline
          ws={ws}
          product={product}
          postNumber={post.number}
          postSlug={post.slug}
          initialTimeline={timeline}
          signedIn={viewer.signedIn}
          viewerIsAdmin={viewer.isAdmin}
          enabledLocales={viewer.enabledLocales}
          aiReplies={viewer.aiReplies}
        />
      </section>
    </div>
    </TranslationScope>
  );
}
