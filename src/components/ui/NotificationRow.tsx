"use client";

// One notification, shown the same way in the bell dropdown and on the full Notifications page,
// plus the helpers both use to mark things read.

export interface NotificationItem {
  _id: string;
  type: "forum_mention" | "new_message" | "query_received" | "notice_posted" | "leave_decision" | "substitute_assigned" | "gate_pass_request" | "gate_pass_decision" | "absence_marked" | "report_card_published" | "diary_posted" | "password_request";
  actorName: string;
  title?: string;
  link?: string;
  forumId?: string;
  forumName?: string;
  conversationId?: string;
  conversationName?: string;
  messagePreview: string;
  read: boolean;
  createdAt: string;
}

// Sent whenever something is marked read, so the bell can refresh its unread dot.
export const NOTIFICATIONS_CHANGED = "notifications-changed";

function announceChange() {
  window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
}

export function markNotificationRead(id: string) {
  fetch(`/api/notifications/${id}`, { method: "PATCH", credentials: "include" })
    .then(announceChange)
    .catch(() => {});
}

export async function markAllNotificationsRead() {
  await fetch("/api/notifications/read-all", { method: "PATCH", credentials: "include" });
  announceChange();
}

/** Where tapping a notification goes: its own link, or (older chat notifications) the right thread. */
export function notificationHref(notification: NotificationItem, portalBasePath: string): string | null {
  if (notification.link) return notification.link;
  if (notification.type === "new_message" && notification.conversationId) {
    return `${portalBasePath}/messages?conversation=${notification.conversationId}`;
  }
  if (notification.forumId) return `${portalBasePath}/forums?forum=${notification.forumId}`;
  return null;
}

function relativeTime(value: string) {
  const diffMs = Date.now() - new Date(value).getTime();
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function NotificationRow({ notification, onOpen }: { notification: NotificationItem; onOpen: () => void }) {
  return (
    <button
      onClick={onOpen}
      className={`w-full text-left px-4 py-3 hover:bg-gray-50 transition-colors ${notification.read ? "" : "bg-orange-50/60"}`}
    >
      <p className="text-sm text-gray-800">
        {notification.title ? (
          <span className="font-semibold">{notification.title}</span>
        ) : (
          <>
            <span className="font-semibold">{notification.actorName}</span>{" "}
            {notification.type === "new_message" ? (
              notification.conversationName ? (
                <>
                  posted in <span className="font-semibold">{notification.conversationName}</span>
                </>
              ) : (
                "sent you a message"
              )
            ) : (
              <>
                mentioned you in <span className="font-semibold">{notification.forumName}</span>
              </>
            )}
          </>
        )}
      </p>
      <p className="text-xs text-gray-500 truncate mt-0.5">{notification.messagePreview}</p>
      <p className="text-[11px] text-gray-400 mt-1">{relativeTime(notification.createdAt)}</p>
    </button>
  );
}
