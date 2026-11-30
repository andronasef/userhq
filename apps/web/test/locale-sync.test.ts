import { describe, it, expect, vi, afterEach } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ back: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { storedLocaleOnMount, persistLocale } from "../lib/i18n/context";

afterEach(() => vi.unstubAllGlobals());

describe("storedLocaleOnMount", () => {
  it("returns the stored language for a signed-in user without a cookie", () => {
    expect(storedLocaleOnMount({ signedIn: true, storedLocale: "de", cookieLang: undefined })).toBe("de");
  });
  it("lets the cookie win, and ignores signed-out or empty stored values", () => {
    expect(storedLocaleOnMount({ signedIn: true, storedLocale: "de", cookieLang: "fr" })).toBeNull();
    expect(storedLocaleOnMount({ signedIn: false, storedLocale: "de" })).toBeNull();
    expect(storedLocaleOnMount({ signedIn: true, storedLocale: null })).toBeNull();
  });
});

describe("persistLocale", () => {
  it("sends one PATCH with the locale, and resolves when the request fails", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await persistLocale("ja", { signedIn: true, storedLocale: "en" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [path, init] = fetchMock.mock.calls[0]!;
    expect(path).toBe("/api/v1/account/preferences");
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(init.body)).toEqual({ locale: "ja" });

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    await expect(persistLocale("ja", { signedIn: true, storedLocale: "en" })).resolves.toBeUndefined();
  });
  it("sends nothing when signed out or unchanged", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await persistLocale("ja", { signedIn: false, storedLocale: null });
    await persistLocale("de", { signedIn: true, storedLocale: "de" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
