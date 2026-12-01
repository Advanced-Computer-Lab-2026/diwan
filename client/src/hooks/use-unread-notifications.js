import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { NOTIFICATIONS_CHANGED_EVENT, notificationService } from '../services/notification-service.js';

// Whether the signed-in user has unread notifications, for the top-bar bell (every role).
// Re-checks on every page change, when the browser tab comes back, and right after something is
// marked read. A failed check keeps the last known answer instead of flashing the dot.
export function useUnreadNotifications(user) {
  const location = useLocation();
  const [hasUnread, setHasUnread] = useState(false);
  const [check, setCheck] = useState(0);

  useEffect(() => {
    const recheck = () => setCheck((count) => count + 1);
    const recheckWhenVisible = () => { if (document.visibilityState === 'visible') recheck(); };
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, recheck);
    window.addEventListener('focus', recheck);
    document.addEventListener('visibilitychange', recheckWhenVisible);
    return () => {
      window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, recheck);
      window.removeEventListener('focus', recheck);
      document.removeEventListener('visibilitychange', recheckWhenVisible);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    notificationService.fetchUnreadCount(user, { signal: controller.signal })
      .then((data) => setHasUnread(Number(data?.unreadCount) > 0))
      .catch(() => { /* keep the last known state */ });
    return () => controller.abort();
  }, [user, location.pathname, check]);

  return hasUnread;
}
