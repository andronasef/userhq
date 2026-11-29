import { afterEach, describe, expect, it, vi } from "vitest";
import { getPushStatus } from "../lib/push";

function stubBrowser(permission: NotificationPermission, hasSub: boolean) {
  vi.stubGlobal("window", { PushManager: class {}, Notification: {} });
  vi.stubGlobal("Notification", { permission });
  const reg = { pushManager: { getSubscription: async () => (hasSub ? { options: { applicationServerKey: null } } : null) } };
  vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => reg } });
}

afterEach(() => vi.unstubAllGlobals());

describe("getPushStatus", () => {
  it("reports browser-level block and not-yet-allowed as needing the prompt", async () => {
    stubBrowser("denied", false);
    expect(await getPushStatus()).toBe("denied");
    stubBrowser("default", false);
    expect(await getPushStatus()).toBe("off");
  });

  it("reports off when allowed but this device has no subscription", async () => {
    stubBrowser("granted", false);
    expect(await getPushStatus()).toBe("off");
  });
});
