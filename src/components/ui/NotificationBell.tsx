"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, ChevronRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useFetch } from "@/hooks/useFetch";
import { usePush } from "@/hooks/usePush";
import { startVisiblePolling } from "@/lib/visiblePolling";
import {
  NOTIFICATIONS_CHANGED,
  NotificationItem,
  NotificationRow,
  markAllNotificationsRead,
  markNotificationRead,
  notificationHref,
} from "./NotificationRow";

const NOTIFICATION_POLL_MS = 120_000;

// Shared notification bell + dropdown, mounted in each portal's navbar. Shows only the latest
// notification; "Show all notifications" opens the portal's full Notifications page.
export function NotificationBell({ portalBasePath }: { portalBasePath: string }) {
  const router = useRouter();
  const [showNotifications, setShowNotifications] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const push = usePush();

  const { data, refetch, setData } = useFetch<{ notifications: NotificationItem[]; unreadCount: number }>(
    "/api/notifications?limit=1",
    { notifications: [], unreadCount: 0 }
  );
  const latest = data.notifications[0];

  useEffect(() => startVisiblePolling(refetch, NOTIFICATION_POLL_MS), [refetch]);

  // Reading things on the full page should clear the dot here too.
  useEffect(() => {
    window.addEventListener(NOTIFICATIONS_CHANGED, refetch);
    return () => window.removeEventListener(NOTIFICATIONS_CHANGED, refetch);
  }, [refetch]);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) setShowNotifications(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  async function markAllRead() {
    setData((prev) => ({ notifications: prev.notifications.map((n) => ({ ...n, read: true })), unreadCount: 0 }));
    await markAllNotificationsRead();
  }

  function handleNotificationClick(notification: NotificationItem) {
    if (!notification.read) {
      markNotificationRead(notification._id);
      setData((prev) => ({
        notifications: prev.notifications.map((n) => (n._id === notification._id ? { ...n, read: true } : n)),
        unreadCount: Math.max(0, prev.unreadCount - 1),
      }));
    }
    setShowNotifications(false);
    const href = notificationHref(notification, portalBasePath);
    if (href) router.push(href);
  }

  return (
    <div className="relative" ref={panelRef}>
      <button
        onClick={() => setShowNotifications((v) => !v)}
        className="relative rounded-full p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-900 transition-colors"
        aria-label="Notifications"
      >
        <Bell size={19} />
        {data.unreadCount > 0 && (
          <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full border-2 border-white bg-orange-600" />
        )}
      </button>

      {showNotifications && (
        // Phones: full width under the top bar (the bell isn't at the screen edge, so a panel lined
        // up with it would run off the left side). Bigger screens: a dropdown under the bell.
        <div className="fixed inset-x-4 top-[4.5rem] sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80 rounded-xl border border-gray-200 bg-white shadow-lg z-50 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
            <p className="text-sm font-semibold text-gray-800">Notifications</p>
            {data.unreadCount > 0 && (
              <button onClick={markAllRead} className="text-xs font-medium text-orange-600 hover:text-orange-700">
                Mark all read
              </button>
            )}
          </div>
          {push.state && push.state !== "unsupported" && (
            <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-gray-100 bg-gray-50/60">
              <div className="min-w-0">
                <p className="text-xs font-medium text-gray-700">Notify me on this device</p>
                {push.state === "blocked" && (
                  <p className="text-[11px] text-gray-400">Blocked. Allow notifications in your browser&apos;s site settings.</p>
                )}
              </div>
              <button
                role="switch"
                aria-checked={push.state === "on"}
                aria-label="Notify me on this device"
                onClick={push.state === "on" ? push.turnOff : push.turnOn}
                disabled={push.busy || push.state === "blocked"}
                className={`relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:opacity-50 ${
                  push.state === "on" ? "bg-orange-600" : "bg-gray-300"
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                    push.state === "on" ? "translate-x-4" : ""
                  }`}
                />
              </button>
            </div>
          )}
          {latest ? (
            <NotificationRow notification={latest} onOpen={() => handleNotificationClick(latest)} />
          ) : (
            <p className="px-4 py-8 text-center text-sm text-gray-400">No notifications yet.</p>
          )}
          <Link
            href={`${portalBasePath}/notifications`}
            onClick={() => setShowNotifications(false)}
            className="flex items-center justify-center gap-1 border-t border-gray-100 px-4 py-2.5 text-sm font-medium text-orange-600 hover:bg-orange-50 transition-colors"
          >
            Show all notifications
            {data.unreadCount > 0 &&<span className="text-gray-400 font-normal">({data.unreadCount} unread)</span>}
            <ChevronRight size={15} />
          </Link>
        </div>
      )}
    </div>
  );
}
