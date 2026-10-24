import webpush from "web-push";
import PushSubscription, { IPushSubscription } from "@/models/PushSubscription";
import Session from "@/models/Session";
import { reportError } from "@/lib/reportError";

// Phone notifications: every bell notification is also pushed to the recipient's devices that
// turned them on. Callers must have already run connectDB().

export interface PushMessage {
  title: string;
  body: string;
  // Portal path the notification opens when tapped.
  link: string;
}

const SEND_TIMEOUT_MS = 5000;

let configured: boolean | null = null;

// Push is optional: without keys (e.g. tests, or a fresh environment) it quietly does nothing.
function pushConfigured(): boolean {
  if (configured !== null) return configured;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  configured = Boolean(publicKey && privateKey && subject);
  if (configured) webpush.setVapidDetails(subject!, publicKey!, privateKey!);
  return configured;
}

/** Saves (or moves to this login) a device's push address. */
export async function saveSubscription(
  auth: { userId: string; sid: string },
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } }
) {
  const session = await Session.findById(auth.sid).select("expiresAt").lean<{ expiresAt: Date }>();
  if (!session) return;
  await PushSubscription.updateOne(
    { endpoint: subscription.endpoint },
    { $set: { keys: subscription.keys, userId: auth.userId, sessionId: auth.sid, expiresAt: session.expiresAt } },
    { upsert: true }
  );
}

export async function removeSubscription(userId: string, endpoint: string) {
  await PushSubscription.deleteOne({ endpoint, userId });
}

/**
 * Pushes one message to all of these users' devices. Only devices whose login session still exists
 * get it. A failure here must never break the action that triggered it, so errors are only logged.
 */
export async function pushToUsers(userIds: string[], message: PushMessage): Promise<void> {
  return pushEach(userIds.map((userId) => ({ userId, message })));
}

/** Like pushToUsers, but each recipient gets their own message (e.g. a link into their own portal). */
export async function pushEach(items: { userId: string; message: PushMessage }[]): Promise<void> {
  if (items.length === 0 || !pushConfigured()) return;

  try {
    const messageFor = new Map(items.map((item) => [item.userId, item.message]));
    const subscriptions = await PushSubscription.find({ userId: { $in: [...messageFor.keys()] } }).lean<IPushSubscription[]>();
    if (subscriptions.length === 0) return;

    const liveSessions = new Set(
      (await Session.find({ _id: { $in: subscriptions.map((s) => s.sessionId) } }).select("_id").lean<{ _id: string }[]>()).map((s) => s._id)
    );
    const live = subscriptions.filter((s) => liveSessions.has(s.sessionId));
    const ended = subscriptions.filter((s) => !liveSessions.has(s.sessionId)).map((s) => s._id);

    const gone: IPushSubscription["_id"][] = [...ended];
    await Promise.allSettled(
      live.map(async (subscription) => {
        const message = messageFor.get(subscription.userId.toString())!;
        try {
          await webpush.sendNotification(
            { endpoint: subscription.endpoint, keys: subscription.keys },
            JSON.stringify({ title: message.title.slice(0, 120), body: message.body.slice(0, 160), link: message.link }),
            { TTL: 24 * 60 * 60, timeout: SEND_TIMEOUT_MS }
          );
        } catch (error) {
          // 404/410: the device unsubscribed or the app was uninstalled.
          const status = (error as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) gone.push(subscription._id);
          else reportError("Push send failed", error);
        }
      })
    );

    if (gone.length > 0) await PushSubscription.deleteMany({ _id: { $in: gone } });
  } catch (error) {
    reportError("Push notification failed", error);
  }
}
