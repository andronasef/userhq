import * as React from "react";
import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SIGN_IN_PROVIDERS } from "@userhq/types";
import { LoginButtons } from "../app/(app)/login/login-buttons";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/login",
  useSearchParams: () => new URLSearchParams(),
}));

const render = (
  providers: React.ComponentProps<typeof LoginButtons>["providers"],
) =>
  renderToStaticMarkup(
    <LoginButtons next="/" rawErrorCode={null} providers={providers} />,
  );

describe("LoginButtons", () => {
  it("shows only the listed providers", () => {
    const html = render(["google", "github"]);
    expect(html).toContain("Continue with Google");
    expect(html).toContain("Continue with GitHub");
    expect(html).not.toContain("Discord");
    expect(html).not.toContain("Apple");
    expect(html.match(/<button/g)).toHaveLength(2);
  });

  it("shows a button for each of the four providers", () => {
    const html = render([...SIGN_IN_PROVIDERS]);
    for (const label of ["Google", "GitHub", "Discord", "Apple"]) {
      expect(html).toContain(`Continue with ${label}`);
    }
    expect(html.match(/<button/g)).toHaveLength(4);
  });
});
