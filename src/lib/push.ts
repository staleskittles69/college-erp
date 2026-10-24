// Browser side of phone notifications: turning them on/off for this device. The server side is
// server/notifications/push.ts; the background script that shows them is public/sw.js.

export type PushState = "unsupported" | "blocked" | "off" | "on";

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

export function isPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean(PUBLIC_KEY) &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration("/");
  return registration ? registration.pushManager.getSubscription() : null;
}

export async function currentPushState(): Promise<PushState> {
  if (!isPushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  if (Notification.permission !== "granted") return "off";
  return (await currentSubscription()) ? "on" : "off";
}

// The push service wants the public key as raw bytes, not the base64url text we store it as.
function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

/** Asks for permission (the browser's own popup) and registers this device. Returns the new state. */
export async function enablePush(): Promise<PushState> {
  if (!isPushSupported()) return "unsupported";
  const permission = await Notification.requestPermission();
  if (permission === "denied") return "blocked";
  if (permission !== "granted") return "off";

  const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  await navigator.serviceWorker.ready;
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(PUBLIC_KEY!) }));

  return (await saveOnServer(subscription)) ? "on" : "off";
}

async function saveOnServer(subscription: PushSubscription): Promise<boolean> {
  const response = await fetch("/api/push/subscribe", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(subscription.toJSON()),
  });
  return response.ok;
}

let synced = false;

/**
 * Once per visit, re-saves an existing subscription against the current login. Needed when someone
 * new logs in on a device that already had notifications on, which would otherwise stay tied to the
 * old (ended) login and get nothing.
 */
export async function syncPush(): Promise<void> {
  if (synced || !isPushSupported() || Notification.permission !== "granted") return;
  synced = true;
  try {
    const subscription = await currentSubscription();
    if (subscription) await saveOnServer(subscription);
  } catch {
    synced = false;
  }
}

/** Stops notifications on this device. Best effort: never throws. */
export async function disablePush(): Promise<void> {
  try {
    if (!isPushSupported()) return;
    const subscription = await currentSubscription();
    if (!subscription) return;
    await fetch("/api/push/subscribe", {
      method: "DELETE",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    }).catch(() => {});
    await subscription.unsubscribe();
  } catch {
    // Nothing useful to do; the server also ignores devices whose login has ended.
  }
}
