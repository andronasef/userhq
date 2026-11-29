import { describe, expect, it, vi } from "vitest";
import { ensurePushSubscription, sameKey, urlBase64ToUint8Array } from "./push";

const bytes = new Uint8Array([251, 255, 0, 62, 63, 1, 2, 3, 250]);
const b64url = Buffer.from(bytes).toString("base64url");

function toBuffer(u: Uint8Array): ArrayBuffer {
  return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;
}

function fakeManager(existing: { key: ArrayBuffer | null } | null) {
  const unsubscribe = vi.fn(async () => true);
  const fresh = { fresh: true };
  const manager = {
    getSubscription: vi.fn(async () =>
      existing ? { options: { applicationServerKey: existing.key }, unsubscribe } : null,
    ),
    subscribe: vi.fn(async () => fresh),
  };
  return { manager: manager as unknown as PushManager, raw: manager, unsubscribe, fresh };
}

describe("urlBase64ToUint8Array", () => {
  it("round-trips base64url without padding", () => {
    expect(Array.from(urlBase64ToUint8Array(b64url))).toEqual(Array.from(bytes));
  });
});

describe("sameKey", () => {
  it("is false for null", () => expect(sameKey(null, bytes)).toBe(false));
  it("is true for identical bytes", () => expect(sameKey(toBuffer(bytes), bytes)).toBe(true));
  it("is false on length or byte difference", () => {
    expect(sameKey(toBuffer(bytes.slice(1)), bytes)).toBe(false);
    const other = bytes.slice();
    other[4] = 0;
    expect(sameKey(toBuffer(other), bytes)).toBe(false);
  });
});

describe("ensurePushSubscription", () => {
  it("subscribes when none exists", async () => {
    const f = fakeManager(null);
    const sub = await ensurePushSubscription(f.manager, b64url);
    expect(sub).toBe(f.fresh);
    expect(f.raw.subscribe).toHaveBeenCalledTimes(1);
    const arg = (f.raw.subscribe.mock.calls as unknown as [{ userVisibleOnly: boolean; applicationServerKey: Uint8Array }][])[0]![0];
    expect(arg.userVisibleOnly).toBe(true);
    expect(Array.from(arg.applicationServerKey)).toEqual(Array.from(bytes));
  });

  it("reuses a subscription with a matching key", async () => {
    const f = fakeManager({ key: toBuffer(bytes) });
    const sub = await ensurePushSubscription(f.manager, b64url);
    expect(sub).not.toBe(f.fresh);
    expect(f.raw.subscribe).not.toHaveBeenCalled();
    expect(f.unsubscribe).not.toHaveBeenCalled();
  });

  it.each([[null], [toBuffer(new Uint8Array([1, 2, 3]))]])("replaces a stale subscription (%#)", async (key) => {
    const f = fakeManager({ key });
    const sub = await ensurePushSubscription(f.manager, b64url);
    expect(f.unsubscribe).toHaveBeenCalledTimes(1);
    expect(f.raw.subscribe).toHaveBeenCalledTimes(1);
    expect(sub).toBe(f.fresh);
  });
});
