import * as React from "react";
import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { AiProviderSettings } from "@userhq/types";
import {
  AiProviderForm,
  aiErrorMessageKey,
} from "../components/ai/ai-provider-form";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

vi.mock("@radix-ui/react-alert-dialog", () => ({
  Root: ({ children, open }: any) => (open ? <div>{children}</div> : null),
  Trigger: ({ children }: any) => <div>{children}</div>,
  Portal: ({ children }: any) => <div>{children}</div>,
  Overlay: ({ children }: any) => <div>{children}</div>,
  Content: ({ children }: any) => <div>{children}</div>,
  Title: ({ children }: any) => <div>{children}</div>,
  Description: ({ children }: any) => <div>{children}</div>,
  Action: ({ children }: any) => <div>{children}</div>,
  Cancel: ({ children }: any) => <div>{children}</div>,
}));

const configured: AiProviderSettings = {
  configured: true,
  baseUrl: "https://api.openai.com/v1",
  model: "gpt-4o-mini",
  apiKeyMask: "…abcd",
  lastTestedAt: "2026-03-01T10:00:00.000Z",
  secretsKeyConfigured: true,
};
const empty: AiProviderSettings = {
  configured: false,
  baseUrl: null,
  model: null,
  apiKeyMask: null,
  lastTestedAt: null,
  secretsKeyConfigured: true,
};

const render = (initial: AiProviderSettings) =>
  renderToStaticMarkup(<AiProviderForm ws="acme" initial={initial} />);

describe("AiProviderForm", () => {
  it("shows the saved values and never renders the stored key", () => {
    const html = render(configured);
    expect(html).toContain("https://api.openai.com/v1");
    expect(html).toContain("gpt-4o-mini");
    const keyInput = html.match(/<input\b[^>]*type="password"[^>]*>/)![0];
    expect(keyInput).not.toMatch(/\svalue=/);
    expect(html).toContain("…abcd");
  });

  it("always shows the privacy notice and offers test and remove when configured", () => {
    const html = render(configured);
    expect(html).toContain("Internal roadmap fields are never sent.");
    expect(html).toContain("Test connection");
    expect(html).toContain("Translate missing now");
    expect(html).toContain("Remove provider");
  });

  it("explains a missing server key and disables Save", () => {
    const html = render({ ...configured, secretsKeyConfigured: false });
    expect(html).toContain("AI_SECRETS_KEY");
    const save = html.match(/<button\b[^>]*>(?:(?!<\/button>)[\s\S])*Save provider/)![0];
    expect(save).toContain('disabled=""');
  });

  it("hides test, remove and the key hint when not configured", () => {
    const html = render(empty);
    expect(html).not.toContain("Test connection");
    expect(html).not.toContain("Translate missing now");
    expect(html).not.toContain("Remove provider");
    expect(html).not.toContain("Leave empty to keep");
    expect(html).toContain("Save provider");
  });

  it("maps provider error codes to ai keys", () => {
    expect(aiErrorMessageKey("provider_auth_failed")).toBe("ai.errAuth");
    expect(aiErrorMessageKey("ai_api_key_required")).toBe("ai.errKeyRequired");
    expect(aiErrorMessageKey("ai_secrets_key_invalid")).toBe("ai.errSecretsKeyInvalid");
    expect(aiErrorMessageKey("provider_rate_limited")).toBe("ai.errRateLimited");
    expect(aiErrorMessageKey("provider_unreachable")).toBe("ai.errUnreachable");
    expect(aiErrorMessageKey("provider_bad_output")).toBe("ai.errBadOutput");
    expect(aiErrorMessageKey("ai_not_configured")).toBe("ai.errNotConfigured");
    expect(aiErrorMessageKey("invalid_url")).toBe("ai.errInvalidUrl");
    expect(aiErrorMessageKey("ai_secrets_key_missing")).toBe("ai.secretsKeyMissing");
    expect(aiErrorMessageKey("whatever")).toBe("ai.errUnreachable");
    expect(aiErrorMessageKey(null)).toBe("ai.errUnreachable");
  });
});
