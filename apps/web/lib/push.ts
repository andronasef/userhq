import { apiFetch } from "./api-client";

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function sameKey(a: ArrayBuffer | null, b: Uint8Array): boolean {
  if (!a || a.byteLength !== b.length) return false;
  const view = new Uint8Array(a);
  return view.every((v, i) => v === b[i]);
}

/**
 * Returns a browser push subscription bound to `publicKey`. A subscription created under a
 * different VAPID key is unsubscribed first: the push service rejects it (403) once the key changes.
 */
export async function ensurePushSubscription(
  pushManager: PushManager,
  publicKey: string,
): Promise<PushSubscription> {
  const key = urlBase64ToUint8Array(publicKey);
  const existing = await pushManager.getSubscription();
  if (existing) {
    if (sameKey(existing.options.applicationServerKey, key)) return existing;
    await existing.unsubscribe();
  }
  return pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key as BufferSource });
}

async function vapidKey(): Promise<string> {
  const { publicKey } = await apiFetch<{ publicKey: string }>("/api/v1/push/vapid-public-key");
  return publicKey;
}

export async function saveSubscription(sub: PushSubscription): Promise<void> {
  const raw = sub.toJSON();
  if (!raw.endpoint || !raw.keys?.p256dh || !raw.keys?.auth) {
    throw new Error("Invalid push subscription received from browser.");
  }
  await apiFetch("/api/v1/push/subscriptions", {
    method: "POST",
    body: {
      endpoint: raw.endpoint,
      keys: { p256dh: raw.keys.p256dh, auth: raw.keys.auth },
      userAgent: navigator.userAgent,
    },
  });
}

export function pushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export type PushStatus = "unsupported" | "denied" | "off" | "on";

/** "on" = permission granted and a subscription under the current VAPID key exists. */
export async function getPushStatus(): Promise<PushStatus> {
  if (!pushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  if (Notification.permission !== "granted") return "off";
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return "off";
  return sameKey(sub.options.applicationServerKey, urlBase64ToUint8Array(await vapidKey())) ? "on" : "off";
}

/** Asks for permission, subscribes this device and registers it with the API. */
export async function enablePush(): Promise<NotificationPermission> {
  const perm = await Notification.requestPermission();
  if (perm !== "granted") return perm;
  const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  await navigator.serviceWorker.ready;
  await saveSubscription(await ensurePushSubscription(reg.pushManager, await vapidKey()));
  return perm;
}

export const PUSH_PROMPT_EVENT = "userhq:push-prompt";

/** Opens the dashboard push prompt (if mounted) when this device isn't receiving push. */
export function requestPushPrompt(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(PUSH_PROMPT_EVENT));
}
