import * as React from "react";
import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  CommentComposer,
  aiReplyPath,
} from "../components/post/comment-composer";
import { aiErrorMessageKey } from "../components/ai/ai-provider-form";
import {
  TranslateWithAi,
  defaultTargetSelection,
  entryTranslateBody,
  overwrittenLocales,
} from "../components/ai/translate-with-ai";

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

describe("Translate with AI", () => {
  it("preselects only the empty tabs", () => {
    expect(defaultTargetSelection(["de", "fr", "ja"], ["fr"])).toEqual([
      "de",
      "ja",
    ]);
  });

  it("detects which selected tabs would be overwritten", () => {
    expect(overwrittenLocales(["de", "fr"], ["fr"])).toEqual(["fr"]);
    expect(overwrittenLocales(["de"], ["fr"])).toEqual([]);
  });

  it("sends only the public roadmap fields, dropping extra keys", () => {
    const body = entryTranslateBody("roadmap", "en", "de", {
      publicTitle: "A",
      publicDescription: "B",
      internalNotes: "CANARY",
    });
    const json = JSON.stringify(body);
    expect(Object.keys(JSON.parse(json)).sort()).toEqual([
      "fields",
      "kind",
      "sourceLocale",
      "targetLocale",
    ]);
    expect(JSON.parse(json).fields).toEqual({
      publicTitle: "A",
      publicDescription: "B",
    });
    expect(json).not.toContain("CANARY");
  });

  it("keeps the changelog and FAQ fields", () => {
    const doc = { type: "doc", content: [] };
    expect(
      entryTranslateBody("changelog", "en", "de", {
        title: "T",
        summary: "S",
        content: doc,
        extra: "x",
      }).fields,
    ).toEqual({ title: "T", summary: "S", content: doc });
    expect(
      entryTranslateBody("faq", "en", "de", {
        question: "Q",
        answer: doc,
        extra: "x",
      }).fields,
    ).toEqual({ question: "Q", answer: doc });
  });

  it("renders the button only when there are targets", () => {
    const render = (targets: any[]) =>
      renderToStaticMarkup(
        <TranslateWithAi
          ws="acme"
          product="core"
          kind="faq"
          sourceLocale="en"
          targets={targets}
          filled={[]}
          getFields={() => ({})}
          onDraft={() => {}}
        />,
      );
    expect(render(["de"])).toContain("Translate with AI");
    expect(render([])).toBe("");
  });
});
