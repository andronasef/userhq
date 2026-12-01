import * as React from "react";
import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { AiProviderEntry, AiProviderSettings, AiUsage } from "@userhq/types";
import {
  AiProviderForm,
  aiErrorMessageKey,
  aiProviderPath,
} from "../components/ai/ai-provider-form";
import { AiUsageDashboard } from "../components/ai/ai-usage-dashboard";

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

const entry = (n: number, over: Partial<AiProviderEntry> = {}): AiProviderEntry => ({
  id: `00000000-0000-4000-8000-00000000000${n}`,
  baseUrl: `https://provider-${n}.example.com/v1`,
  model: `model-${n}`,
  apiKeyMask: `…key${n}`,
  lastTestedAt: n === 1 ? "2026-03-01T10:00:00.000Z" : null,
  ...over,
});
const settingsOf = (n: number, over: Partial<AiProviderSettings> = {}): AiProviderSettings => ({
  configured: n > 0,
  secretsKeyConfigured: true,
  providers: Array.from({ length: n }, (_, i) => entry(i + 1)),
  ...over,
});

const render = (initial: AiProviderSettings) =>
  renderToStaticMarkup(<AiProviderForm ws="acme" initial={initial} />);
const buttonByLabel = (html: string, label: string) =>
  [...html.matchAll(/<button\b[^>]*>/g)].map((m) => m[0]).filter((b) => b.includes(`aria-label="${label}"`));

describe("AiProviderForm", () => {
  it("lists providers in order as Primary then Backup 1, with masks and no stored key", () => {
    const html = render(settingsOf(2));
    expect(html.indexOf("Primary")).toBeGreaterThan(-1);
    expect(html.indexOf("Backup 1")).toBeGreaterThan(html.indexOf("Primary"));
    for (const v of ["https://provider-1.example.com/v1", "https://provider-2.example.com/v1", "…key1", "…key2"]) {
      expect(html).toContain(v);
    }
    const keyInputs = html.match(/<input\b[^>]*type="password"[^>]*>/g)!;
    expect(keyInputs).toHaveLength(2);
    for (const i of keyInputs) expect(i).not.toMatch(/\svalue=/);
    expect(html).toContain("Add backup provider");
  });

  it("disables the first Move up and the last Move down", () => {
    const html = render(settingsOf(2));
    const up = buttonByLabel(html, "Move up");
    const down = buttonByLabel(html, "Move down");
    expect(up).toHaveLength(2);
    expect(down).toHaveLength(2);
    expect(up[0]).toContain('disabled=""');
    expect(up[1]).not.toContain('disabled=""');
    expect(down[0]).not.toContain('disabled=""');
    expect(down[1]).toContain('disabled=""');
  });

  it("hides Add backup provider at 3 providers", () => {
    const html = render(settingsOf(3));
    expect(html).toContain("Backup 2");
    expect(html).not.toContain("Add backup provider");
  });

  it("always shows the privacy notice and offers test, remove and sweep when configured", () => {
    const html = render(settingsOf(1));
    expect(html).toContain("Internal roadmap fields are never sent.");
    expect(html).toContain("Test connection");
    expect(html).toContain("Translate missing now");
    expect(html).toContain("Remove provider");
    expect(buttonByLabel(html, "Move up")).toHaveLength(0); // nothing to reorder with one provider
  });

  it("explains a missing server key and disables every Save", () => {
    const html = render(settingsOf(2, { secretsKeyConfigured: false, configured: false }));
    expect(html).toContain("AI_SECRETS_KEY");
    const saves = [...html.matchAll(/<button\b[^>]*>(?:(?!<\/button>)[\s\S])*?Save provider/g)].map((m) => m[0]);
    expect(saves).toHaveLength(2);
    for (const s of saves) expect(s).toContain('disabled=""');
    expect(html).not.toContain("Add backup provider");
  });

  it("with no providers renders one blank Primary form and no provider actions", () => {
    const html = render(settingsOf(0));
    expect(html).toContain("Primary");
    expect(html.match(/type="password"/g)).toHaveLength(1);
    for (const hidden of ["Test connection", "Translate missing now", "Remove provider", "Leave empty to keep", "Add backup provider"]) {
      expect(html).not.toContain(hidden);
    }
    expect(buttonByLabel(html, "Move up")).toHaveLength(0);
    expect(html).toContain("Save provider");
  });

  it("builds the provider routes", () => {
    expect(aiProviderPath("acme")).toBe("/api/v1/workspaces/acme/ai/providers");
    expect(aiProviderPath("acme", "p1")).toBe("/api/v1/workspaces/acme/ai/providers/p1");
    expect(aiProviderPath("acme", "p1", "test")).toBe("/api/v1/workspaces/acme/ai/providers/p1/test");
    expect(aiProviderPath("acme", "p1", "move")).toBe("/api/v1/workspaces/acme/ai/providers/p1/move");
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
    expect(aiErrorMessageKey("ai_provider_limit")).toBe("ai.errProviderLimit");
    expect(aiErrorMessageKey("whatever")).toBe("ai.errUnreachable");
    expect(aiErrorMessageKey(null)).toBe("ai.errUnreachable");
  });
});

describe("AiUsageDashboard provider column", () => {
  it("shows the Provider header and the provider host of a recent row", () => {
    const usage: AiUsage = {
      totals: { requests: 1, failed: 0, promptTokens: 1, completionTokens: 1 },
      daily: [{ date: "2026-03-01", requests: 1, failed: 0, promptTokens: 1, completionTokens: 1 }],
      byFeature: [{ feature: "reply", requests: 1, failed: 0, promptTokens: 1, completionTokens: 1 }],
      recent: [
        {
          id: "00000000-0000-4000-8000-000000000009",
          createdAt: "2026-03-01T10:00:00.000Z",
          feature: "reply",
          outcome: "ok",
          model: "gpt-4o-mini",
          provider: "api.openai.com",
          productName: null,
          promptTokens: 1,
          completionTokens: 1,
          durationMs: 10,
        },
      ],
    };
    const html = renderToStaticMarkup(<AiUsageDashboard usage={usage} />);
    expect(html).toContain("Provider");
    expect(html).toContain("api.openai.com");
    expect(html).toContain("gpt-4o-mini");
  });
});
