import { useMemo, useState } from "react";
import { Bell, CheckCheck, Filter, Inbox, Search, XCircle } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button, Card, Input } from "../../../../Components";
import NotificationCard from "../../DeptTPO/Notifications/NotificationCard";
import {
  useMarkAllSpocNotificationsRead,
  useMarkSpocNotificationRead,
  useSpocNotifications,
} from "../../../../Services/Queries/spocNotification.queries";
import {
  notificationTypes,
  toNotificationView,
} from "../../../../Utils/notification.utils";

const Notification = () => {
  const navigate = useNavigate();
  const { data = [], isLoading, isError, error, refetch } = useSpocNotifications();
  const markRead = useMarkSpocNotificationRead();
  const markAllRead = useMarkAllSpocNotificationsRead();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");

  const notifications = useMemo(() => data.map(toNotificationView), [data]);
  const unreadCount = notifications.filter((notification) => !notification.read).length;

  const filteredNotifications = useMemo(() => {
    const query = search.trim().toLowerCase();
    return notifications.filter((notification) => {
      const matchesType = filter === "all" || notification.type === filter;
      const searchable = [
        notification.title,
        notification.message,
        notification.company,
        notification.date,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return matchesType && (!query || searchable.includes(query));
    });
  }, [notifications, search, filter]);

  const openNotification = (notification) => {
    const openDestination = () => {
      if (notification.applicationId) {
        navigate(`/spoc/applications/${notification.applicationId}`);
      } else if (notification.eventType?.startsWith("noc_")) {
        navigate("/spoc/nocs");
      }
    };

    if (notification.read) {
      openDestination();
      return;
    }
    markRead.mutate(notification.id, { onSettled: openDestination });
  };

  return (
    <main className="min-h-screen bg-cream px-4 py-6 sm:px-6 lg:px-8">
      <title>Notifications | SPOC Portal | Internship NOC</title>
      <meta name="robots" content="noindex, nofollow" />
      <div className="mx-auto w-full max-w-7xl space-y-6">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <span className="eyebrow">SPOC Portal</span>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
              Notifications
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-ink-muted">
              Application updates, review requests, and NOC activity for your department.
            </p>
          </div>
          {unreadCount > 0 && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => markAllRead.mutate()}
              disabled={markAllRead.isPending}
              className="w-full sm:w-auto"
            >
              <CheckCheck size={16} />
              {markAllRead.isPending ? "Marking..." : "Mark all as read"}
            </Button>
          )}
        </header>

        <div className="grid gap-4 sm:grid-cols-2">
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-xl bg-brand-700 text-white">
                <Bell size={18} />
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">Total notifications</p>
                <p className="mt-1 text-2xl font-semibold text-ink">{isLoading ? "–" : notifications.length}</p>
              </div>
            </div>
          </Card>
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                <Inbox size={18} />
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">Unread</p>
                <p className="mt-1 text-2xl font-semibold text-ink">{isLoading ? "–" : unreadCount}</p>
              </div>
            </div>
          </Card>
        </div>

        <Card className="p-4 sm:p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="flex-1">
              <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search notifications..." />
            </div>
            <label className="flex items-center gap-2 text-sm text-ink-muted">
              <Filter size={16} />
              <span className="sr-only">Filter notification category</span>
              <select
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                className="h-10 rounded-lg border border-border bg-white px-3 text-sm text-ink outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
              >
                <option value="all">All notifications</option>
                <option value={notificationTypes.APPLICATION}>Applications</option>
                <option value={notificationTypes.VERIFICATION}>Verification</option>
                <option value={notificationTypes.DOCUMENT}>Documents</option>
                <option value={notificationTypes.INTERNSHIP}>Internships</option>
                <option value={notificationTypes.SYSTEM}>System</option>
              </select>
            </label>
          </div>
        </Card>

        {isLoading ? (
          <div className="space-y-3" role="status" aria-label="Loading notifications">
            {[1, 2, 3].map((item) => <div key={item} className="h-28 animate-pulse rounded-xl border border-border bg-cream-soft" />)}
            <span className="sr-only">Loading notifications...</span>
          </div>
        ) : isError ? (
          <Card className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <XCircle className="h-10 w-10 text-red-600" />
            <h2 className="mt-4 text-base font-semibold text-ink">Unable to load notifications</h2>
            <p role="alert" className="mt-1 max-w-md text-sm text-ink-muted">
              {error?.response?.data?.message || error?.message || "Something went wrong while loading notifications."}
            </p>
            <Button type="button" variant="secondary" size="sm" className="mt-4" onClick={() => refetch()}>
              Try again
            </Button>
          </Card>
        ) : filteredNotifications.length ? (
          <div className="space-y-3">
            {filteredNotifications.map((notification) => (
              <NotificationCard
                key={notification.id}
                notification={notification}
                onClick={openNotification}
                onMarkAsRead={(id) => markRead.mutate(id)}
              />
            ))}
          </div>
        ) : (
          <Card className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-cream-dark text-ink-muted">
              <Search size={20} />
            </div>
            <h2 className="mt-4 text-base font-semibold text-ink">No notifications found</h2>
            <p className="mt-1 max-w-md text-sm text-ink-muted">
              {notifications.length === 0 ? "You have no notifications yet." : "Try changing your search or notification filter."}
            </p>
          </Card>
        )}
      </div>
    </main>
  );
};

export default Notification;
