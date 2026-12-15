import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import { schema } from "@userhq/db";
import { ModulesContainer, MetadataScanner } from "@nestjs/core";
import { RequestMethod } from "@nestjs/common";
import { PATH_METADATA, METHOD_METADATA } from "@nestjs/common/constants.js";
import { IS_PUBLIC } from "../src/auth/decorators.js";
import { createTestApp } from "./support/test-app.js";
import { seedTenants, type Seed } from "./support/seed.js";

const CROSS_TENANT_ROUTES: Record<
  string,
  (s: Seed) => { url: string; body?: unknown; method?: string }
> = {
  "GET /workspaces/:ws/products/:product/badges": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/badges`,
  }),
  "POST /workspaces/:ws/products/:product/badges": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/badges`,
    body: { name: "New", slug: "new" },
  }),
  "PATCH /workspaces/:ws/products/:product/badges/:badgeId": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/badges/${s.b.badgeId}`,
    body: { name: "Changed" },
  }),
  "DELETE /workspaces/:ws/products/:product/badges/:badgeId": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/badges/${s.b.badgeId}`,
  }),
  "POST /workspaces/:ws/products/:product/badges/:badgeId/rules": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/badges/${s.b.badgeId}/rules`,
    body: { paramKey: "tier", matchValue: "pro" },
  }),
  "DELETE /workspaces/:ws/products/:product/badges/:badgeId/rules/:ruleId": (
    s,
  ) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/badges/${s.b.badgeId}/rules/${s.b.badgeRuleId}`,
  }),
  "GET /workspaces/:ws/products/:product/users": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/users`,
  }),
  "POST /workspaces/:ws/products/:product/users/:userId/badges": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/users/${s.b.userId}/badges`,
    body: { badgeId: s.b.badgeId },
  }),
  "DELETE /workspaces/:ws/products/:product/users/:userId/badges/:badgeId": (
    s,
  ) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/users/${s.b.userId}/badges/${s.b.badgeId}`,
  }),
  "GET /workspaces/:ws": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}`,
  }),
  "PATCH /workspaces/:ws": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}`,
    body: { name: "Renamed" },
  }),
  "DELETE /workspaces/:ws": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}`,
  }),
  "GET /workspaces/:ws/members": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/members`,
  }),
  "DELETE /workspaces/:ws/members/:userId": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/members/${s.b.memberUserId}`,
  }),
  "POST /workspaces/:ws/leave": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/leave`,
  }),
  "GET /workspaces/:ws/invites": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/invites`,
  }),
  "POST /workspaces/:ws/invites": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/invites`,
    body: { email: "other@example.com" },
  }),
  "DELETE /workspaces/:ws/invites/:id": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/invites/${s.b.inviteId}`,
  }),
  "POST /workspaces/:ws/products": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products`,
    body: { name: "Test Product", slug: "p-test" },
  }),
  "GET /workspaces/:ws/products": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products`,
  }),
  "GET /workspaces/:ws/products/:product": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}`,
  }),
  "PATCH /workspaces/:ws/products/:product": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}`,
    body: { name: "Changed" },
  }),
  "DELETE /workspaces/:ws/products/:product": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}`,
  }),
  "GET /workspaces/:ws/products/:product/locales/swap-preview": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/locales/swap-preview?target=es`,
  }),
  "POST /workspaces/:ws/products/:product/push-follow": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/push-follow`,
  }),
  "DELETE /workspaces/:ws/products/:product/push-follow": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/push-follow`,
  }),
  "GET /workspaces/:ws/products/:product/statuses": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/statuses`,
  }),
  "POST /workspaces/:ws/products/:product/statuses": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/statuses`,
    body: { name: "New Status", type: "review", color: "#6B7280" },
  }),
  "PATCH /workspaces/:ws/products/:product/statuses/:statusId": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/statuses/${s.b.statusId}`,
    body: { name: "Updated Status" },
  }),
  "PUT /workspaces/:ws/products/:product/statuses/:statusId/default": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/statuses/${s.b.statusId}/default`,
  }),
  "PUT /workspaces/:ws/products/:product/statuses/order": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/statuses/order`,
    body: { ids: [s.b.statusId!] },
  }),
  "DELETE /workspaces/:ws/products/:product/statuses/:statusId": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/statuses/${s.b.statusId}?moveTo=${s.b.statusId}`,
  }),
  "GET /workspaces/:ws/products/:product/categories": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/categories`,
  }),
  "POST /workspaces/:ws/products/:product/categories": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/categories`,
    body: { name: "New Category" },
  }),
  "PATCH /workspaces/:ws/products/:product/categories/:id": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/categories/${s.b.categoryId}`,
    body: { name: "Renamed Category" },
  }),
  "DELETE /workspaces/:ws/products/:product/categories/:id": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/categories/${s.b.categoryId}`,
  }),
  "POST /workspaces/:ws/products/:product/posts": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/posts`,
    body: { title: "Cross Tenant Post", description: "Test post description" },
  }),
  "PUT /workspaces/:ws/products/:product/posts/:number/status": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/posts/${s.b.postNumber}/status`,
    body: { statusId: s.b.statusId, version: 1 },
  }),
  "GET /workspaces/:ws/products/:product/posts": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/posts`,
  }),
  "GET /workspaces/:ws/products/:product/posts/:number": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/posts/${s.b.postNumber}`,
  }),
  "PATCH /workspaces/:ws/products/:product/posts/:number": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/posts/${s.b.postNumber}`,
    body: { title: "Foreign edit", version: 1 },
  }),
  "DELETE /workspaces/:ws/products/:product/posts/:number": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/posts/${s.b.postNumber}`,
  }),
  "POST /workspaces/:ws/products/:product/posts/:number/comments": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/posts/${s.b.postNumber}/comments`,
    body: { body: "Foreign reply" },
  }),
  "PATCH /workspaces/:ws/products/:product/comments/:id": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/comments/${s.b.commentId}`,
    body: { body: "Foreign edit", version: 1 },
  }),
  "DELETE /workspaces/:ws/products/:product/comments/:id": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/comments/${s.b.commentId}`,
  }),
  "GET /workspaces/:ws/products/:product/posts/:number/voters": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/posts/${s.b.postNumber}/voters`,
  }),
  "POST /workspaces/:ws/products/:product/posts/:number/restore": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/posts/${s.b.postNumber}/restore`,
  }),
  "GET /workspaces/:ws/products/:product/comments/deleted": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/comments/deleted`,
  }),
  "POST /workspaces/:ws/products/:product/comments/:id/restore": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/comments/${s.b.commentId}/restore`,
  }),
  "POST /workspaces/:ws/products/:product/posts/:number/merge": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/posts/${s.b.postNumber}/merge`,
    body: { targetNumber: s.b.postNumber },
  }),
  "POST /workspaces/:ws/products/:product/posts/merge": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/posts/merge`,
    body: { keepNumber: s.b.postNumber, mergeNumbers: [s.b.postNumber] },
  }),
  "GET /workspaces/:ws/products/:product/roadmap": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/roadmap`,
  }),
  "GET /workspaces/:ws/products/:product/roadmap/search-posts": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/roadmap/search-posts`,
  }),
  "POST /workspaces/:ws/products/:product/roadmap": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/roadmap`,
    body: { statusId: s.b.statusId!, internalTitle: "Cross Tenant Test" },
  }),
  "PATCH /workspaces/:ws/products/:product/roadmap/:id/move": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/roadmap/${s.b.roadmapItemId}/move`,
    body: { statusId: s.b.statusId!, targetRank: "a1" },
  }),
  "PATCH /workspaces/:ws/products/:product/roadmap/:id": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/roadmap/${s.b.roadmapItemId}`,
    body: { internalTitle: "Updated Title" },
  }),
  "DELETE /workspaces/:ws/products/:product/roadmap/:id": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/roadmap/${s.b.roadmapItemId}`,
  }),
  "POST /workspaces/:ws/products/:product/roadmap/:id/link": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/roadmap/${s.b.roadmapItemId}/link`,
    body: { postId: s.b.postId! },
  }),
  "DELETE /workspaces/:ws/products/:product/roadmap/:id/unlink/:postId": (
    s,
  ) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/roadmap/${s.b.roadmapItemId}/unlink/${s.b.postId}`,
  }),
  // Changelog
  "GET /workspaces/:ws/products/:product/changelog": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/changelog`,
  }),
  "POST /workspaces/:ws/products/:product/changelog": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/changelog`,
    body: {
      title: "Cross Tenant Changelog",
      content: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "Changelog content" }],
          },
        ],
      },
    },
  }),
  "GET /workspaces/:ws/products/:product/changelog/tags": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/changelog/tags`,
  }),
  "POST /workspaces/:ws/products/:product/changelog/tags": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/changelog/tags`,
    body: { name: "Cross Tag", color: "#6366F1" },
  }),
  "DELETE /workspaces/:ws/products/:product/changelog/tags/:tagId": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/changelog/tags/${s.b.changelogTagId}`,
  }),
  "GET /workspaces/:ws/products/:product/changelog/:id": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/changelog/${s.b.changelogEntryId}`,
  }),
  "PATCH /workspaces/:ws/products/:product/changelog/:id": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/changelog/${s.b.changelogEntryId}`,
    body: { title: "Updated Changelog Title" },
  }),
  "DELETE /workspaces/:ws/products/:product/changelog/:id": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/changelog/${s.b.changelogEntryId}`,
  }),
  "POST /workspaces/:ws/products/:product/changelog/:id/publish": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/changelog/${s.b.changelogEntryId}/publish`,
  }),
  "POST /workspaces/:ws/products/:product/changelog/:id/unpublish": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/changelog/${s.b.changelogEntryId}/unpublish`,
  }),
  // Workspace Feedback Dashboard (All Boards)
  "GET /workspaces/:ws/requests": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/requests`,
  }),
  "GET /workspaces/:ws/comments": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/comments`,
  }),
  "POST /workspaces/:ws/comments/:id/handled": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/comments/${s.b.commentId}/handled`,
  }),
  "DELETE /workspaces/:ws/comments/:id/handled": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/comments/${s.b.commentId}/handled`,
  }),
  "POST /workspaces/:ws/comments/:id/reply": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/comments/${s.b.commentId}/reply`,
    body: { body: "Cross-tenant reply" },
  }),
  "POST /workspaces/:ws/comments/:id/read": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/comments/${s.b.commentId}/read`,
  }),
  // FAQ
  "GET /workspaces/:ws/products/:product/faq": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/faq`,
  }),
  "GET /workspaces/:ws/products/:product/faq/categories": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/faq/categories`,
  }),
  "POST /workspaces/:ws/products/:product/faq/categories": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/faq/categories`,
    body: { name: "Cross Category" },
  }),
  "PATCH /workspaces/:ws/products/:product/faq/categories/:id/reorder": (
    s,
  ) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/faq/categories/${s.b.faqCategoryId}/reorder`,
    body: { targetRank: "a1" },
  }),
  "PATCH /workspaces/:ws/products/:product/faq/categories/:id": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/faq/categories/${s.b.faqCategoryId}`,
    body: { name: "Renamed Cross Category" },
  }),
  "DELETE /workspaces/:ws/products/:product/faq/categories/:id": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/faq/categories/${s.b.faqCategoryId}`,
  }),
  "POST /workspaces/:ws/products/:product/faq/questions": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/faq/questions`,
    body: {
      categoryId: s.b.faqCategoryId!,
      question: "Cross Tenant FAQ Question?",
      answer: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "Answer content" }],
          },
        ],
      },
    },
  }),
  "PATCH /workspaces/:ws/products/:product/faq/questions/:id/reorder": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/faq/questions/${s.b.faqQuestionId}/reorder`,
    body: { targetRank: "a1" },
  }),
  "PATCH /workspaces/:ws/products/:product/faq/questions/:id": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/faq/questions/${s.b.faqQuestionId}`,
    body: { question: "Updated FAQ question text?" },
  }),
  "DELETE /workspaces/:ws/products/:product/faq/questions/:id": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/faq/questions/${s.b.faqQuestionId}`,
  }),
  // Export
  "GET /workspaces/:ws/export/feedback": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/export/feedback`,
  }),
  // API Keys
  "GET /workspaces/:ws/api-keys": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/api-keys`,
  }),
  "POST /workspaces/:ws/api-keys": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/api-keys`,
    body: { name: "Cross Test Key", scopes: ["requests:read"] },
  }),
  "PATCH /workspaces/:ws/api-keys/:id": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/api-keys/${s.b.apiKeyId}`,
    body: { displayName: "Cross Test" },
  }),
  "DELETE /workspaces/:ws/api-keys/:id": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/api-keys/${s.b.apiKeyId}`,
  }),
  // Webhooks
  "GET /workspaces/:ws/ai": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/ai`,
  }),
  "POST /workspaces/:ws/ai/providers": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/ai/providers`,
    body: { baseUrl: "https://api.example.test/v1", model: "m", apiKey: "sk-test-1234" },
  }),
  "PUT /workspaces/:ws/ai/providers/:id": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/ai/providers/${crypto.randomUUID()}`,
    body: { baseUrl: "https://api.example.test/v1", model: "m", apiKey: "sk-test-1234" },
  }),
  "DELETE /workspaces/:ws/ai/providers/:id": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/ai/providers/${crypto.randomUUID()}`,
  }),
  "POST /workspaces/:ws/ai/providers/:id/test": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/ai/providers/${crypto.randomUUID()}/test`,
  }),
  "POST /workspaces/:ws/ai/providers/:id/move": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/ai/providers/${crypto.randomUUID()}/move`,
    body: { direction: "up" },
  }),
  "GET /workspaces/:ws/ai/usage": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/ai/usage`,
  }),
  "POST /workspaces/:ws/ai/sweep": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/ai/sweep`,
  }),
  "POST /workspaces/:ws/products/:product/ai/reply": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/ai/reply`,
    body: { postNumber: 1, notes: "thanks, fixed in the next release" },
  }),
  "POST /workspaces/:ws/products/:product/ai/translate-entry": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/products/${s.b.productSlug}/ai/translate-entry`,
    body: {
      kind: "faq",
      sourceLocale: "en",
      targetLocale: "de",
      fields: { question: "How do I reset my password?", answer: { type: "doc", content: [] } },
    },
  }),
  "GET /workspaces/:ws/webhooks": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/webhooks`,
  }),
  "POST /workspaces/:ws/webhooks": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/webhooks`,
    body: { url: "https://example.com/webhook", events: ["post.created"] },
  }),
  "GET /workspaces/:ws/webhooks/:id": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/webhooks/${crypto.randomUUID()}`,
  }),
  "PATCH /workspaces/:ws/webhooks/:id": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/webhooks/${crypto.randomUUID()}`,
    body: { description: "Updated" },
  }),
  "DELETE /workspaces/:ws/webhooks/:id": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/webhooks/${crypto.randomUUID()}`,
  }),
  "GET /workspaces/:ws/webhooks/:id/deliveries": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/webhooks/${crypto.randomUUID()}/deliveries`,
  }),
  "POST /workspaces/:ws/webhooks/:id/deliveries/:deliveryId/redeliver": (
    s,
  ) => ({
    url: `/api/v1/workspaces/${s.b.slug}/webhooks/${crypto.randomUUID()}/deliveries/${crypto.randomUUID()}/redeliver`,
  }),
  "POST /workspaces/:ws/webhooks/:id/ping": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/webhooks/${crypto.randomUUID()}/ping`,
  }),
  "POST /workspaces/:ws/webhooks/:id/rotate-secret": (s) => ({
    url: `/api/v1/workspaces/${s.b.slug}/webhooks/${crypto.randomUUID()}/rotate-secret`,
  }),
};

describe("Cross-tenant 404 isolation (Plan 02-03)", () => {
  let testApp: Awaited<ReturnType<typeof createTestApp>>;
  let seed: Seed;
  let discoveredRoutes: string[] = [];

  beforeAll(async () => {
    testApp = await createTestApp();
    seed = await seedTenants(testApp);

    const modulesContainer = testApp.app.get(ModulesContainer);
    const metadataScanner = new MetadataScanner();
    const routeSet = new Set<string>();

    for (const moduleRef of modulesContainer.values()) {
      for (const controllerWrapper of moduleRef.controllers.values()) {
        const { instance, metatype } = controllerWrapper;
        if (!instance || !metatype) continue;

        const isPublicClass = Reflect.getMetadata(IS_PUBLIC, metatype);
        const controllerPath = Reflect.getMetadata(PATH_METADATA, metatype);
        if (!controllerPath) continue;

        const prototype = Object.getPrototypeOf(instance);
        const methodNames = metadataScanner.getAllMethodNames(prototype);

        for (const methodName of methodNames) {
          const handler = prototype[methodName];
          const isPublicHandler = Reflect.getMetadata(IS_PUBLIC, handler);
          if (isPublicClass || isPublicHandler) continue;

          const methodPath = Reflect.getMetadata(PATH_METADATA, handler);
          const requestMethod = Reflect.getMetadata(METHOD_METADATA, handler);
          if (requestMethod === undefined) continue;

          const verb = RequestMethod[requestMethod];
          const cPath = Array.isArray(controllerPath)
            ? controllerPath[0]
            : controllerPath;
          const mPath = methodPath
            ? Array.isArray(methodPath)
              ? methodPath[0]
              : methodPath
            : "";
          const fullPath =
            "/" +
            [cPath, mPath]
              .map((p) => p.replace(/^\/+|\/+$/g, ""))
              .filter(Boolean)
              .join("/");

          if (fullPath.startsWith("/workspaces/:ws")) {
            routeSet.add(`${verb} ${fullPath}`);
          }
        }
      }
    }

    discoveredRoutes = Array.from(routeSet).sort();
  });

  afterAll(async () => {
    await testApp.close();
  });

  it("discovered :ws routes equal CROSS_TENANT_ROUTES keys", () => {
    const configuredKeys = Object.keys(CROSS_TENANT_ROUTES).sort();
    const missing = discoveredRoutes.filter((r) => !CROSS_TENANT_ROUTES[r]);

    expect(
      missing,
      `Missing routes in CROSS_TENANT_ROUTES: ${missing.join(", ")}. Add the new :ws route to CROSS_TENANT_ROUTES.`,
    ).toEqual([]);

    expect(configuredKeys).toEqual(discoveredRoutes);
  });

  for (const [routeKey, getReq] of Object.entries(CROSS_TENANT_ROUTES)) {
    it(`cross-tenant isolation for ${routeKey}: returns 404 to foreign tenant`, async () => {
      const [verb] = routeKey.split(" ");
      const { url, body } = getReq(seed);

      const req = request(testApp.http);
      let r: request.Test;

      switch (verb) {
        case "GET":
          r = req.get(url);
          break;
        case "POST":
          r = req.post(url).send(body as any);
          break;
        case "PATCH":
          r = req.patch(url).send(body as any);
          break;
        case "PUT":
          r = req.put(url).send(body as any);
          break;
        case "DELETE":
          r = req.delete(url);
          break;
        default:
          throw new Error(`Unsupported method: ${verb}`);
      }

      const res = await r
        .set("Cookie", seed.a.cookie)
        .set("Origin", testApp.env.PUBLIC_URL);

      expect(res.status).toBe(404);
      expect(res.body.code).toBe("not_found");
    });
  }

  it("tenant A's own product rejects tenant B's badge, rule and user ids without mutation", async () => {
    const base = `/api/v1/workspaces/${seed.a.slug}/products/${seed.a.productSlug}`;
    const badgeBefore = await testApp.db
      .select()
      .from(schema.productBadges)
      .where(eq(schema.productBadges.id, seed.b.badgeId!));
    const ruleBefore = await testApp.db
      .select()
      .from(schema.productBadgeRules)
      .where(eq(schema.productBadgeRules.id, seed.b.badgeRuleId!));
    const grantsBefore = await testApp.db
      .select()
      .from(schema.userProductBadges)
      .where(eq(schema.userProductBadges.productId, seed.b.productId!));
    const [ownBadge] = await testApp.db
      .insert(schema.productBadges)
      .values({ productId: seed.a.productId!, name: "Own", slug: "own" })
      .returning();
    for (const [method, path, body] of [
      ["patch", `/badges/${seed.b.badgeId}`, { name: "Foreign" }],
      ["delete", `/badges/${seed.b.badgeId}`, undefined],
      [
        "post",
        `/badges/${seed.b.badgeId}/rules`,
        { paramKey: "x", matchValue: "y" },
      ],
      [
        "delete",
        `/badges/${ownBadge.id}/rules/${seed.b.badgeRuleId}`,
        undefined,
      ],
      ["post", `/users/${seed.b.userId}/badges`, { badgeId: ownBadge.id }],
      ["delete", `/users/${seed.b.userId}/badges/${seed.b.badgeId}`, undefined],
    ] as const) {
      const res = await request(testApp.http)
        [method](base + path)
        .set("Cookie", seed.a.cookie)
        .set("Origin", testApp.env.PUBLIC_URL)
        .send(body);
      expect(res.status).toBe(404);
    }
    expect(
      await testApp.db
        .select()
        .from(schema.productBadges)
        .where(eq(schema.productBadges.id, seed.b.badgeId!)),
    ).toEqual(badgeBefore);
    expect(
      await testApp.db
        .select()
        .from(schema.productBadgeRules)
        .where(eq(schema.productBadgeRules.id, seed.b.badgeRuleId!)),
    ).toEqual(ruleBefore);
    expect(
      await testApp.db
        .select()
        .from(schema.userProductBadges)
        .where(eq(schema.userProductBadges.productId, seed.b.productId!)),
    ).toEqual(grantsBefore);
  });

  it("tenant B's comment is untouched after the foreign-tenant route sweep", async () => {
    const rows = await testApp.db
      .select()
      .from(schema.comments)
      .where(eq(schema.comments.postId, seed.b.postId!));
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(seed.b.commentId);
    expect(rows[0].body).toBe("Tenant B Comment 1");
    expect(rows[0].handledAt).toBeNull();
    expect(rows[0].handledById).toBeNull();
    const reads = await testApp.db
      .select()
      .from(schema.commentReads)
      .where(eq(schema.commentReads.commentId, seed.b.commentId!));
    expect(reads).toHaveLength(0);
  });

  it("tenant B's product has no push follows after the foreign-tenant route sweep", async () => {
    const rows = await testApp.db
      .select()
      .from(schema.pushFollowedProducts)
      .where(eq(schema.pushFollowedProducts.productId, seed.b.productId!));
    expect(rows).toHaveLength(0);
  });

  it("tenant A's own workspace cannot act on tenant B's real comment id (404 comment_not_found, no mutation)", async () => {
    const base = `/api/v1/workspaces/${seed.a.slug}/comments/${seed.b.commentId}`;
    const send = (method: "post" | "delete", path: string, body?: unknown) => {
      const r = request(testApp.http)
        [method](`${base}${path}`)
        .set("Cookie", seed.a.cookie)
        .set("Origin", testApp.env.PUBLIC_URL);
      return body ? r.send(body as any) : r;
    };
    const results = [
      await send("post", "/handled"),
      await send("delete", "/handled"),
      await send("post", "/reply", { body: "Cross-tenant reply" }),
      await send("post", "/read"),
    ];
    for (const res of results) {
      expect(res.status).toBe(404);
      expect(res.body.code).toBe("comment_not_found");
    }

    const rows = await testApp.db
      .select()
      .from(schema.comments)
      .where(eq(schema.comments.postId, seed.b.postId!));
    expect(rows).toHaveLength(1);
    expect(rows[0].handledAt).toBeNull();
    expect(rows[0].handledById).toBeNull();
    const reads = await testApp.db
      .select()
      .from(schema.commentReads)
      .where(eq(schema.commentReads.commentId, seed.b.commentId!));
    expect(reads).toHaveLength(0);
  });

  it("workspace A's slug with workspace B's product slug returns 404", async () => {
    const res = await request(testApp.http)
      .get(`/api/v1/workspaces/${seed.a.slug}/products/${seed.b.productSlug}`)
      .set("Cookie", seed.a.cookie)
      .set("Origin", testApp.env.PUBLIC_URL);

    expect(res.status).toBe(404);
    expect(res.body.code).toBe("not_found");
  });

  it("workspace A's own product with workspace B's statusId returns 404 on PATCH, PUT default, and DELETE", async () => {
    // PATCH
    const patchRes = await request(testApp.http)
      .patch(
        `/api/v1/workspaces/${seed.a.slug}/products/${seed.a.productSlug}/statuses/${seed.b.statusId}`,
      )
      .set("Cookie", seed.a.cookie)
      .set("Origin", testApp.env.PUBLIC_URL)
      .send({ name: "Hacked" });
    expect(patchRes.status).toBe(404);
    expect(patchRes.body.code).toBe("not_found");

    // PUT default
    const putRes = await request(testApp.http)
      .put(
        `/api/v1/workspaces/${seed.a.slug}/products/${seed.a.productSlug}/statuses/${seed.b.statusId}/default`,
      )
      .set("Cookie", seed.a.cookie)
      .set("Origin", testApp.env.PUBLIC_URL);
    expect(putRes.status).toBe(404);
    expect(putRes.body.code).toBe("not_found");

    // DELETE
    const delRes = await request(testApp.http)
      .delete(
        `/api/v1/workspaces/${seed.a.slug}/products/${seed.a.productSlug}/statuses/${seed.b.statusId}?moveTo=${seed.a.statusId}`,
      )
      .set("Cookie", seed.a.cookie)
      .set("Origin", testApp.env.PUBLIC_URL);
    expect(delRes.status).toBe(404);
    expect(delRes.body.code).toBe("not_found");
  });
});
