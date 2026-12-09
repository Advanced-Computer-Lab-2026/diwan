// The top-bar bell asks for the unread-notifications count on every signed-in page
// (hooks/use-unread-notifications.js). Tests that pin a page's own requests drop that one.
export const BELL_REQUEST = '/api/notifications/unread-count';

export const pageCalls = (fetch) => fetch.mock.calls.filter(([path]) => path !== BELL_REQUEST);
