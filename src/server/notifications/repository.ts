import Notification, { INotification } from "@/models/Notification";

const DEFAULT_LIMIT = 30;

function serializeNotification(notification: INotification) {
  return {
    _id: notification._id.toString(),
    type: notification.type,
    actorName: notification.actorName,
    forumId: notification.forumId?.toString(),
    forumName: notification.forumName,
    conversationId: notification.conversationId?.toString(),
    conversationName: notification.conversationName,
    messageId: notification.messageId?.toString(),
    messagePreview: notification.messagePreview,
    title: notification.title,
    link: notification.link,
    read: notification.read,
    createdAt: notification.createdAt,
  };
}

/**
 * The latest notifications (older than `before`, when given) plus how many are unread in total.
 * `hasMore` says whether there are older ones still to load.
 */
export async function bellFor(userId: string, { limit = DEFAULT_LIMIT, before }: { limit?: number; before?: Date } = {}) {
  const filter: Record<string, unknown> = { recipientUserId: userId };
  if (before) filter.createdAt = { $lt: before };
  const [found, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).limit(limit + 1).lean<INotification[]>(),
    Notification.countDocuments({ recipientUserId: userId, read: false }),
  ]);
  return { notifications: found.slice(0, limit).map(serializeNotification), unreadCount, hasMore: found.length > limit };
}

/** Marks one of this user's notifications read; false if it isn't theirs or doesn't exist. */
export async function markRead(userId: string, id: string) {
  return (await Notification.updateOne({ _id: id, recipientUserId: userId }, { $set: { read: true } })).matchedCount > 0;
}

export async function markAllRead(userId: string) {
  return (await Notification.updateMany({ recipientUserId: userId, read: false }, { $set: { read: true } })).modifiedCount;
}
