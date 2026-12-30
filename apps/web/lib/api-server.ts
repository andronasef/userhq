import "server-only";
import { headers } from "next/headers";
import { getRequestLocale } from "./i18n/server";
import { cache } from "react";
import { z } from "zod";
import {
  MeResponseSchema,
  type MeResponse,
  PublicPortalProductSchema,
  type PublicPortalProduct,
  PublicPortalDirectorySchema,
  type PublicPortalDirectory,
  WorkspaceSchema,
  type Workspace,
  InviteRowSchema,
  type InviteRow,
  InviteLookupSchema,
  type InviteLookup,
  MemberRowSchema,
  type MemberRow,
  ProductSummarySchema,
  type ProductSummary,
  ProductDetailSchema,
  type ProductDetail,
  StatusSchema,
  type Status,
  CategorySchema,
  type Category,
  PlatformWorkspacePageSchema,
  type PlatformWorkspacePage,
  PlatformWorkspaceDetailSchema,
  type PlatformWorkspaceDetail,
  PlatformUserPageSchema,
  type PlatformUserPage,
  PublicBoardPageSchema,
  type PublicBoardPage,
  PublicPostPageSchema,
  type PublicPostPage,
  AdminPostPageSchema,
  type AdminPostPage,
  DeletedPostPageSchema,
  type DeletedPostPage,
  DeletedCommentPageSchema,
  type DeletedCommentPage,
  AdminPostDetailSchema,
  type AdminPostDetail,
  UnsubscribeStateSchema,
  type UnsubscribeState,
  AccountSchema,
  type Account,
  AdminRoadmapListResponseSchema,
  type AdminRoadmapListResponse,
  PublicRoadmapListResponseSchema,
  type PublicRoadmapListResponse,
  PublicRoadmapDetailResponseSchema,
  ActivityListResponseSchema,
  type ActivityListResponse,
  type PublicRoadmapDetailResponse,
  PublicChangelogFeedResponseSchema,
  type PublicChangelogFeedResponse,
  PublicChangelogEntrySchema,
  type PublicChangelogEntry,
  AdminChangelogListResponseSchema,
  type AdminChangelogListResponse,
  AdminChangelogEntrySchema,
  type AdminChangelogEntry,
  ChangelogTagSchema,
  type ChangelogTag,
  PublicFaqResponseSchema,
  type PublicFaqResponse,
  AdminFaqResponseSchema,
  type AdminFaqResponse,
  WorkspaceRequestsResponseSchema,
  type WorkspaceRequestsResponse,
  WorkspaceCommentsResponseSchema,
  type WorkspaceCommentsResponse,
  type WorkspaceRequestsQuery,
  type WorkspaceCommentsQuery,
  apiKeyListResponseSchema,
  type ApiKeyListResponse,
  webhookSubscriptionListResponseSchema,
  type WebhookSubscriptionListResponse,
  AiProviderSettingsSchema,
  type AiProviderSettings,
  AiUsageSchema,
  type AiUsage,
  ANONYMOUS_ME,
  SignInProvidersResponseSchema,
  type SignInProvider,
  FollowedProductItemSchema,
  type FollowedProductItem,
} from "@userhq/types";

export async function apiServer(
  path: string,
  init?: RequestInit,
): Promise<Response> {
  const apiInternalUrl = process.env.API_INTERNAL_URL;
  if (!apiInternalUrl) {
    throw new Error(
      "apiServer: API_INTERNAL_URL environment variable is required",
    );
  }

  const incomingHeaders = await headers();
  const cookie = incomingHeaders.get("cookie") ?? "";

  const targetUrl = new URL(path, apiInternalUrl);

  const forwardHeaders = new Headers();
  if (cookie) {
    forwardHeaders.set("cookie", cookie);
  }
  // The API resolves the viewer's language from this for visitors without a locale cookie.
  const acceptLanguage = incomingHeaders.get("accept-language");
  if (acceptLanguage) {
    forwardHeaders.set("accept-language", acceptLanguage);
  }

  if (init?.headers) {
    const customHeaders = new Headers(init.headers);
    for (const [k, v] of customHeaders.entries()) {
      if (k.toLowerCase() !== "host" && k.toLowerCase() !== "cookie") {
        forwardHeaders.set(k, v);
      }
    }
  }

  forwardHeaders.set("x-userhq-browser", "context");
  return fetch(targetUrl, {
    ...init,
    headers: forwardHeaders,
    cache: "no-store",
  });
}

export const getMe: () => Promise<MeResponse> = cache(async () => {
  try {
    const res = await apiServer("/api/v1/me");
    if (!res.ok) {
      console.error(`getMe failed: ${res.status}`);
      return ANONYMOUS_ME;
    }
    const data = await res.json();
    return MeResponseSchema.parse(data);
  } catch (error) {
    const errorName = error instanceof Error ? error.message : String(error);
    console.error(`getMe failed: ${errorName}`);
    return ANONYMOUS_ME;
  }
});

/** Which sign-in buttons to show. Google and GitHub are required env, so they are the fallback. */
export async function getSignInProviders(): Promise<SignInProvider[]> {
  try {
    const res = await apiServer("/api/v1/sign-in-providers");
    if (!res.ok) throw new Error(String(res.status));
    return SignInProvidersResponseSchema.parse(await res.json()).providers;
  } catch (error) {
    const errorName = error instanceof Error ? error.message : String(error);
    console.error(`getSignInProviders failed: ${errorName}`);
    return ["google", "github"];
  }
}

export type ApiReadResult<T> =
  | {
      ok: true;
      data: T;
      analyticsContext?: { workspace_id: string; product_id?: string };
    }
  | { ok: false; status: number; code: string | null };

/** Public portal reads are served in the visitor's language (API falls back to the product default). */
async function localizedPath(path: string): Promise<string> {
  return `${path}?lang=${await getRequestLocale()}`;
}

export async function apiRead<T>(
  path: string,
  schema: z.ZodType<T>,
): Promise<ApiReadResult<T>> {
  const res = await apiServer(path, { method: "GET" });

  if (res.ok) {
    const json = await res.json();
    let analyticsContext:
      { workspace_id: string; product_id?: string } | undefined;
    try {
      const raw = res.headers.get("x-userhq-analytics-context");
      if (raw && raw.length < 500) {
        const value = JSON.parse(Buffer.from(raw, "base64url").toString());
        if (
          /^[a-f0-9]{32}$/.test(value.workspace_id) &&
          (!value.product_id || /^[a-f0-9]{32}$/.test(value.product_id))
        )
          analyticsContext = {
            workspace_id: value.workspace_id,
            product_id: value.product_id,
          };
      }
    } catch {
      /* optional context cannot affect a page read */
    }
    return {
      ok: true,
      data: schema.parse(json),
      ...(analyticsContext ? { analyticsContext } : {}),
    };
  }

  if (res.status >= 400 && res.status < 500) {
    let code: string | null = null;
    try {
      const errJson = await res.json();
      if (errJson && typeof errJson.code === "string") {
        code = errJson.code;
      }
    } catch {
      // unreadable body
    }
    return { ok: false, status: res.status, code };
  }

  throw new Error(`apiRead error: ${res.status} ${res.statusText} for ${path}`);
}

export const getPortalProduct = cache(
  (
    ws: string,
    product: string,
  ): Promise<ApiReadResult<PublicPortalProduct>> => {
    return apiRead(
      "/api/v1/portal/" +
        encodeURIComponent(ws) +
        "/" +
        encodeURIComponent(product),
      PublicPortalProductSchema,
    );
  },
);

export const getBoard = cache(
  (
    ws: string,
    product: string,
    search: string,
  ): Promise<ApiReadResult<PublicBoardPage>> => {
    const qs = search ? `?${search}` : "";
    return apiRead(
      "/api/v1/portal/" +
        encodeURIComponent(ws) +
        "/" +
        encodeURIComponent(product) +
        "/posts" +
        qs,
      PublicBoardPageSchema,
    );
  },
);

export const getPost = cache(
  (
    ws: string,
    product: string,
    number: number,
  ): Promise<ApiReadResult<PublicPostPage>> => {
    return apiRead(
      "/api/v1/portal/" +
        encodeURIComponent(ws) +
        "/" +
        encodeURIComponent(product) +
        "/posts/" +
        encodeURIComponent(String(number)),
      PublicPostPageSchema,
    );
  },
);

export const getWorkspace = cache(
  (ws: string): Promise<ApiReadResult<Workspace>> => {
    return apiRead(
      "/api/v1/workspaces/" + encodeURIComponent(ws),
      WorkspaceSchema,
    );
  },
);

export const getPlatformInvites = cache(
  (): Promise<ApiReadResult<InviteRow[]>> => {
    return apiRead("/api/v1/platform/invites", z.array(InviteRowSchema));
  },
);

export const getInvite = cache(
  (token: string): Promise<ApiReadResult<InviteLookup>> => {
    return apiRead(
      "/api/v1/invites/" + encodeURIComponent(token),
      InviteLookupSchema,
    );
  },
);

export const getMembers = cache(
  (ws: string): Promise<ApiReadResult<MemberRow[]>> => {
    return apiRead(
      "/api/v1/workspaces/" + encodeURIComponent(ws) + "/members",
      z.array(MemberRowSchema),
    );
  },
);

export const getTeamInvites = cache(
  (ws: string): Promise<ApiReadResult<InviteRow[]>> => {
    return apiRead(
      "/api/v1/workspaces/" + encodeURIComponent(ws) + "/invites",
      z.array(InviteRowSchema),
    );
  },
);

export const getProducts = cache(
  (ws: string): Promise<ApiReadResult<ProductSummary[]>> => {
    return apiRead(
      "/api/v1/workspaces/" + encodeURIComponent(ws) + "/products",
      z.array(ProductSummarySchema),
    );
  },
);

export const getProduct = cache(
  (ws: string, product: string): Promise<ApiReadResult<ProductDetail>> => {
    return apiRead(
      "/api/v1/workspaces/" +
        encodeURIComponent(ws) +
        "/products/" +
        encodeURIComponent(product),
      ProductDetailSchema,
    );
  },
);

export const getStatuses = cache(
  (ws: string, product: string): Promise<ApiReadResult<Status[]>> => {
    return apiRead(
      "/api/v1/workspaces/" +
        encodeURIComponent(ws) +
        "/products/" +
        encodeURIComponent(product) +
        "/statuses",
      z.array(StatusSchema),
    );
  },
);

export const getCategories = cache(
  (ws: string, product: string): Promise<ApiReadResult<Category[]>> => {
    return apiRead(
      "/api/v1/workspaces/" +
        encodeURIComponent(ws) +
        "/products/" +
        encodeURIComponent(product) +
        "/categories",
      z.array(CategorySchema),
    );
  },
);

export const getPortalDirectory = cache(
  (ws: string): Promise<ApiReadResult<PublicPortalDirectory>> => {
    return apiRead(
      "/api/v1/portal/" + encodeURIComponent(ws),
      PublicPortalDirectorySchema,
    );
  },
);

export const getPlatformWorkspaces = cache(
  (
    q?: string,
    page?: number,
  ): Promise<ApiReadResult<PlatformWorkspacePage>> => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (page && page > 1) params.set("page", String(page));
    const qs = params.toString() ? `?${params.toString()}` : "";
    return apiRead(
      `/api/v1/platform/workspaces${qs}`,
      PlatformWorkspacePageSchema,
    );
  },
);

export const getPlatformWorkspace = cache(
  (id: string): Promise<ApiReadResult<PlatformWorkspaceDetail>> => {
    return apiRead(
      `/api/v1/platform/workspaces/${encodeURIComponent(id)}`,
      PlatformWorkspaceDetailSchema,
    );
  },
);

export const getPlatformUsers = cache(
  (q?: string, page?: number): Promise<ApiReadResult<PlatformUserPage>> => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (page && page > 1) params.set("page", String(page));
    const qs = params.toString() ? `?${params.toString()}` : "";
    return apiRead(`/api/v1/platform/users${qs}`, PlatformUserPageSchema);
  },
);

export async function publicHost(): Promise<string> {
  const incomingHeaders = await headers();
  return (
    incomingHeaders.get("x-forwarded-host") ??
    incomingHeaders.get("host") ??
    "localhost:8080"
  );
}

export async function publicOrigin(): Promise<string> {
  const incomingHeaders = await headers();
  const proto = incomingHeaders.get("x-forwarded-proto") ?? "http";
  const host = await publicHost();
  return `${proto}://${host}`;
}

export const getAdminPosts = cache(
  (
    ws: string,
    product: string,
    search?: {
      q?: string;
      sort?: string;
      category?: string;
      status?: string;
      cursor?: string;
    },
  ): Promise<ApiReadResult<AdminPostPage>> => {
    const params = new URLSearchParams();
    if (search?.q) params.set("q", search.q);
    if (search?.sort) params.set("sort", search.sort);
    if (search?.category) params.set("category", search.category);
    if (search?.status) params.set("status", search.status);
    if (search?.cursor) params.set("cursor", search.cursor);
    const qs = params.toString() ? `?${params.toString()}` : "";
    return apiRead(
      `/api/v1/workspaces/${encodeURIComponent(ws)}/products/${encodeURIComponent(product)}/posts${qs}`,
      AdminPostPageSchema,
    );
  },
);

export const getDeletedPosts = cache(
  (
    ws: string,
    product: string,
    cursor?: string,
  ): Promise<ApiReadResult<DeletedPostPage>> => {
    const params = new URLSearchParams({ view: "deleted" });
    if (cursor) params.set("cursor", cursor);
    return apiRead(
      `/api/v1/workspaces/${encodeURIComponent(ws)}/products/${encodeURIComponent(product)}/posts?${params.toString()}`,
      DeletedPostPageSchema,
    );
  },
);

export const getDeletedComments = cache(
  (ws: string, product: string): Promise<ApiReadResult<DeletedCommentPage>> => {
    return apiRead(
      `/api/v1/workspaces/${encodeURIComponent(ws)}/products/${encodeURIComponent(product)}/comments/deleted`,
      DeletedCommentPageSchema,
    );
  },
);

export const getAdminPost = cache(
  (
    ws: string,
    product: string,
    number: number | string,
  ): Promise<ApiReadResult<AdminPostDetail>> => {
    return apiRead(
      `/api/v1/workspaces/${encodeURIComponent(ws)}/products/${encodeURIComponent(product)}/posts/${encodeURIComponent(String(number))}`,
      AdminPostDetailSchema,
    );
  },
);

export const getUnsubscribe = cache(
  (token: string): Promise<ApiReadResult<UnsubscribeState>> => {
    return apiRead(
      "/api/v1/unsubscribe/" + encodeURIComponent(token),
      UnsubscribeStateSchema,
    );
  },
);

export const getAccount = cache((): Promise<ApiReadResult<Account>> => {
  return apiRead("/api/v1/account", AccountSchema);
});

export const getAdminRoadmap = cache(
  (
    ws: string,
    product: string,
  ): Promise<ApiReadResult<AdminRoadmapListResponse>> => {
    return apiRead(
      `/api/v1/workspaces/${encodeURIComponent(ws)}/products/${encodeURIComponent(product)}/roadmap`,
      AdminRoadmapListResponseSchema,
    );
  },
);

export const getPublicRoadmap = cache(
  (
    ws: string,
    product: string,
  ): Promise<ApiReadResult<PublicRoadmapListResponse>> => {
    return localizedPath(
      `/api/v1/portal/${encodeURIComponent(ws)}/${encodeURIComponent(product)}/roadmap`,
    ).then((path) => apiRead(path, PublicRoadmapListResponseSchema));
  },
);

export const getPublicRoadmapItem = cache(
  (
    ws: string,
    product: string,
    id: string,
  ): Promise<ApiReadResult<PublicRoadmapDetailResponse>> => {
    return localizedPath(
      `/api/v1/portal/${encodeURIComponent(ws)}/${encodeURIComponent(product)}/roadmap/${encodeURIComponent(id)}`,
    ).then((path) => apiRead(path, PublicRoadmapDetailResponseSchema));
  },
);

export const getActivity = cache(
  (
    ws: string,
    product: string,
  ): Promise<ApiReadResult<ActivityListResponse>> => {
    return apiRead(
      `/api/v1/portal/${encodeURIComponent(ws)}/${encodeURIComponent(product)}/activity`,
      ActivityListResponseSchema,
    );
  },
);

export const getPublicChangelogFeed = cache(
  (
    ws: string,
    product: string,
  ): Promise<ApiReadResult<PublicChangelogFeedResponse>> => {
    return localizedPath(
      `/api/v1/portal/${encodeURIComponent(ws)}/${encodeURIComponent(product)}/changelog`,
    ).then((path) => apiRead(path, PublicChangelogFeedResponseSchema));
  },
);

export const getPublicChangelogEntry = cache(
  (
    ws: string,
    product: string,
    slug: string,
  ): Promise<ApiReadResult<PublicChangelogEntry>> => {
    return localizedPath(
      `/api/v1/portal/${encodeURIComponent(ws)}/${encodeURIComponent(product)}/changelog/${encodeURIComponent(slug)}`,
    ).then((path) => apiRead(path, PublicChangelogEntrySchema));
  },
);

export const getAdminChangelogList = cache(
  (
    ws: string,
    product: string,
  ): Promise<ApiReadResult<AdminChangelogListResponse>> => {
    return apiRead(
      `/api/v1/workspaces/${encodeURIComponent(ws)}/products/${encodeURIComponent(product)}/changelog`,
      AdminChangelogListResponseSchema,
    );
  },
);

export const getAdminChangelogEntry = cache(
  (
    ws: string,
    product: string,
    id: string,
  ): Promise<ApiReadResult<AdminChangelogEntry>> => {
    return apiRead(
      `/api/v1/workspaces/${encodeURIComponent(ws)}/products/${encodeURIComponent(product)}/changelog/${encodeURIComponent(id)}`,
      AdminChangelogEntrySchema,
    );
  },
);

export const getAdminChangelogTags = cache(
  (ws: string, product: string): Promise<ApiReadResult<ChangelogTag[]>> => {
    return apiRead(
      `/api/v1/workspaces/${encodeURIComponent(ws)}/products/${encodeURIComponent(product)}/changelog/tags`,
      z.array(ChangelogTagSchema),
    );
  },
);

export const getPublicFaqTree = cache(
  (ws: string, product: string): Promise<ApiReadResult<PublicFaqResponse>> => {
    return localizedPath(
      `/api/v1/portal/${encodeURIComponent(ws)}/${encodeURIComponent(product)}/faq`,
    ).then((path) => apiRead(path, PublicFaqResponseSchema));
  },
);

export const getAdminFaqCategories = cache(
  (ws: string, product: string): Promise<ApiReadResult<AdminFaqResponse>> => {
    return apiRead(
      `/api/v1/workspaces/${encodeURIComponent(ws)}/products/${encodeURIComponent(product)}/faq`,
      AdminFaqResponseSchema,
    );
  },
);

export const getWorkspaceRequests = cache(
  (
    ws: string,
    query?: WorkspaceRequestsQuery,
  ): Promise<ApiReadResult<WorkspaceRequestsResponse>> => {
    const params = new URLSearchParams();
    if (query?.product) params.set("product", query.product);
    if (query?.statusId) params.set("statusId", query.statusId);
    if (query?.statusType) params.set("statusType", query.statusType);
    if (query?.categoryId) params.set("categoryId", query.categoryId);
    if (query?.createdFrom) params.set("createdFrom", query.createdFrom);
    if (query?.createdTo) params.set("createdTo", query.createdTo);
    if (query?.search) params.set("search", query.search);
    if (query?.sort) params.set("sort", query.sort);
    if (query?.cursor) params.set("cursor", query.cursor);
    if (query?.limit) params.set("limit", String(query.limit));
    const qs = params.toString();
    return apiRead(
      `/api/v1/workspaces/${encodeURIComponent(ws)}/requests${qs ? `?${qs}` : ""}`,
      WorkspaceRequestsResponseSchema,
    );
  },
);

export const getWorkspaceComments = cache(
  (
    ws: string,
    query?: WorkspaceCommentsQuery,
  ): Promise<ApiReadResult<WorkspaceCommentsResponse>> => {
    const params = new URLSearchParams();
    if (query?.product) params.set("product", query.product);
    if (query?.attention) params.set("attention", query.attention);
    if (query?.cursor) params.set("cursor", query.cursor);
    if (query?.limit) params.set("limit", String(query.limit));
    const qs = params.toString();
    return apiRead(
      `/api/v1/workspaces/${encodeURIComponent(ws)}/comments${qs ? `?${qs}` : ""}`,
      WorkspaceCommentsResponseSchema,
    );
  },
);

export const getPushFollowedProducts = cache(
  (): Promise<ApiReadResult<FollowedProductItem[]>> => {
    return apiRead(
      "/api/v1/push/followed-products",
      z.array(FollowedProductItemSchema),
    );
  },
);

export const getWorkspaceApiKeys = cache(
  (ws: string): Promise<ApiReadResult<ApiKeyListResponse>> => {
    return apiRead(
      `/api/v1/workspaces/${encodeURIComponent(ws)}/api-keys`,
      apiKeyListResponseSchema,
    );
  },
);

export const getWorkspaceWebhooks = cache(
  (ws: string): Promise<ApiReadResult<WebhookSubscriptionListResponse>> => {
    return apiRead(
      `/api/v1/workspaces/${encodeURIComponent(ws)}/webhooks`,
      webhookSubscriptionListResponseSchema,
    );
  },
);

export const getWorkspaceAi = cache(
  (ws: string): Promise<ApiReadResult<AiProviderSettings>> => {
    return apiRead(
      `/api/v1/workspaces/${encodeURIComponent(ws)}/ai`,
      AiProviderSettingsSchema,
    );
  },
);

export const getWorkspaceAiUsage = cache(
  (ws: string): Promise<ApiReadResult<AiUsage>> => {
    return apiRead(`/api/v1/workspaces/${encodeURIComponent(ws)}/ai/usage`, AiUsageSchema);
  },
);
