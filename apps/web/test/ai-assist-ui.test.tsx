import * as React from "react";
import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  CommentComposer,
  aiReplyPath,
} from "../components/post/comment-composer";
import { aiErrorMessageKey } from "../components/ai/ai-provider-form";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

const composer = (props: { aiReplies?: boolean; variant?: "portal" | "dashboard" }) =>
  renderToStaticMarkup(
    <CommentComposer
      ws="acme"
      product="core"
      postNumber={3}
      onSuccess={() => {}}
      {...props}
    />,
  );

describe("Write with AI", () => {
  it("posts to the admin route for both the portal and the dashboard composer", () => {
    expect(aiReplyPath("acme", "core")).toBe(
      "/api/v1/workspaces/acme/products/core/ai/reply",
    );
  });

  it("shows the trigger only when aiReplies is true", () => {
    expect(composer({ aiReplies: true })).toContain("Write with AI");
    expect(composer({ aiReplies: true, variant: "dashboard" })).toContain(
      "Write with AI",
    );
    expect(composer({ aiReplies: false })).not.toContain("Write with AI");
    expect(composer({})).not.toContain("Write with AI");
  });

  it("maps assist error codes to ai keys and keeps the provider mappings", () => {
    expect(aiErrorMessageKey("ai_rate_limited")).toBe("ai.errRateLimited");
    expect(aiErrorMessageKey("ai_bad_output")).toBe("ai.errBadOutput");
    expect(aiErrorMessageKey("ai_not_configured")).toBe("ai.errNotConfigured");
    expect(aiErrorMessageKey("ai_provider_error")).toBe("ai.errUnreachable");
    expect(aiErrorMessageKey("whatever")).toBe("ai.errUnreachable");
    expect(aiErrorMessageKey("provider_auth_failed")).toBe("ai.errAuth");
  });
});
