"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import {
  NotificationItem,
  NotificationRow,
  markAllNotificationsRead,
  markNotificationRead,
  notificationHref,
} from "@/components/ui/NotificationRow";

const PAGE_SIZE = 30;

interface Page {
  notifications: NotificationItem[];
  unreadCount: number;
  hasMore: boolean;
}

// The full Notifications page (opened from the bell's "Show all notifications"). Same rows as the
// bell, 30 at a time with "Load more"; the bell keeps notifications for 3 months.
export function NotificationsList({ portalBasePath }: { portalBasePath: string }) {
  const router = useRouter();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);

  const load = useCallback(async (before?: string) => {
    const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
    if (before) params.set("before", before);
    const response = await fetch(`/api/notifications?${params}`, { credentials: "include" });
    if (!response.ok) throw new Error("Failed to load notifications");
    return (await response.json()) as Page;
  }, []);

  useEffect(() => {
    load()
      .then((page) => {
        setItems(page.notifications);
        setUnreadCount(page.unreadCount);
        setHasMore(page.hasMore);
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, [load]);

  async function loadMore() {
    const oldest = items[items.length - 1];
    if (!oldest) return;
    setLoadingMore(true);
    try {
      const page = await load(oldest.createdAt);
      setItems((prev) => [...prev, ...page.notifications]);
      setUnreadCount(page.unreadCount);
      setHasMore(page.hasMore);
    } catch {
      setError(true);
    } finally {
      setLoadingMore(false);
    }
  }

  async function markAllRead() {
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnreadCount(0);
    await markAllNotificationsRead().catch(() => {});
  }

  function open(notification: NotificationItem) {
    if (!notification.read) {
      markNotificationRead(notification._id);
      setItems((prev) => prev.map((n) => (n._id === notification._id ? { ...n, read: true } : n)));
      setUnreadCount((count) => Math.max(0, count - 1));
    }
    const href = notificationHref(notification, portalBasePath);
    if (href) router.push(href);
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader title="Notifications" subtitle="Everything that's come your way in the last 3 months." />

      {loading ? (
        <div className="rounded-xl border border-gray-200 bg-white shadow-sm divide-y divide-gray-100">
          {[...Array(4)].map((_, skeletonIdx) => (
            <div key={skeletonIdx} className="px-4 py-3 animate-pulse space-y-2">
              <div className="h-4 bg-gray-100 rounded w-1/2" />
              <div className="h-3 bg-gray-100 rounded w-3/4" />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Bell size={30} />}
          iconClassName="bg-orange-50 text-orange-500"
          title={error ? "Couldn't load notifications" : "No notifications yet"}
          subtitle={error ? "Please check your connection and try again." : "When something needs you, it'll show up here."}
        />
      ) : (
        <div className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
            <p className="text-sm text-gray-500">{unreadCount > 0 ? `${unreadCount} unread` : "All caught up"}</p>
            {unreadCount > 0 && (
              <button onClick={markAllRead} className="text-sm font-medium text-orange-600 hover:text-orange-700">
                Mark all read
              </button>
            )}
          </div>
          <ul className="divide-y divide-gray-100">
            {items.map((notification) => (
              <li key={notification._id}>
                <NotificationRow notification={notification} onOpen={() => open(notification)} />
              </li>
            ))}
          </ul>
          {hasMore && (
            <button
              onClick={loadMore}
              disabled={loadingMore}
              className="w-full border-t border-gray-100 px-4 py-3 text-sm font-medium text-orange-600 hover:bg-orange-50 disabled:opacity-60 transition-colors"
            >
              {loadingMore ? "Loading…" : "Load more"}
            </button>
          )}
          {error && <p className="border-t border-gray-100 px-4 py-3 text-center text-sm text-red-500">Couldn&apos;t load more. Please try again.</p>}
        </div>
      )}
    </div>
  );
}
