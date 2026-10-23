import Notification, { INotification } from "@/models/Notification";

const BELL_LIMIT = 30;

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

/** The bell: the latest notifications plus how many are unread. */
export async function bellFor(userId: string) {
  const [notifications, unreadCount] = await Promise.all([
    Notification.find({ recipientUserId: userId }).sort({ createdAt: -1 }).limit(BELL_LIMIT).lean<INotification[]>(),
    Notification.countDocuments({ recipientUserId: userId, read: false }),
  ]);
  return { notifications: notifications.map(serializeNotification), unreadCount };
}

/** Marks one of this user's notifications read; false if it isn't theirs or doesn't exist. */
export async function markRead(userId: string, id: string) {
  return (await Notification.updateOne({ _id: id, recipientUserId: userId }, { $set: { read: true } })).matchedCount > 0;
}

export async function markAllRead(userId: string) {
  return (await Notification.updateMany({ recipientUserId: userId, read: false }, { $set: { read: true } })).modifiedCount;
}
