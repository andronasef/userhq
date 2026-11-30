import * as React from "react";
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ProductDetail } from "@userhq/types";
import { ProductAiForm } from "../app/dashboard/[ws]/[product]/settings/product-ai-form";

const product: ProductDetail = {
  features: { board: true, roadmap: true, changelog: true, faq: true },
  slug: "core",
  name: "Core",
  accentColor: "#2563EB",
  accentTextColor: null,
  logoUrl: null,
  logoUploadId: null,
  tagline: null,
  websiteUrl: null,
};

const switches = (html: string) =>
  Object.fromEntries(
    (html.match(/<input\b[^>]*role="switch"[^>]*>/g) ?? []).map((tag) => [
      tag.match(/id="ai-(\w+)"/)![1],
      tag.includes('checked=""'),
    ]),
  );

const render = (p: ProductDetail, providerConfigured: boolean) =>
  renderToStaticMarkup(<ProductAiForm ws="acme" product={p} providerConfigured={providerConfigured} />);

describe("ProductAiForm", () => {
  it("defaults both switches on when the product has no ai field", () => {
    expect(switches(render(product, true))).toEqual({ translation: true, replies: true });
  });

  it("reflects the stored switches", () => {
    const html = render({ ...product, ai: { translation: false, replies: true } }, true);
    expect(switches(html)).toEqual({ translation: false, replies: true });
  });

  it("points to Settings -> AI only when no provider is configured", () => {
    const missing = render(product, false);
    expect(missing).toContain("Configure an AI provider in Settings");
    expect(missing).toContain('href="/dashboard/acme/settings/ai"');
    const ok = render(product, true);
    expect(ok).not.toContain("Configure an AI provider");
    expect(ok).not.toContain("/dashboard/acme/settings/ai");
  });
});
