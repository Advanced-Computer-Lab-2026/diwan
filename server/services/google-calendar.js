import AppError from '../utils/app-error.js';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const EVENTS_URL = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
// Req 116: permission to manage calendar events only, nothing else in the Google account
export const GOOGLE_CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';

const googleFailed = () => new AppError(502, 'Google Calendar could not be updated. Please try again', { code: 'GOOGLE_SYNC_FAILED' });

const getConfig = () => {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI } = process.env;
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REDIRECT_URI) {
    throw new AppError(503, 'Calendar sync is not set up on this server yet', { code: 'CALENDAR_NOT_CONFIGURED' });
  }
  return { clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET, redirectUri: GOOGLE_REDIRECT_URI };
};

// Google's own sign-in and consent page; the student types their password there, never in Diwan
export function buildGoogleAuthUrl(state) {
  const { clientId, redirectUri } = getConfig();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: GOOGLE_CALENDAR_SCOPE,
    state,
    access_type: 'online',
    prompt: 'select_account',
  });
  return `${AUTH_URL}?${params}`;
}

// Swaps the one-time code from Google for a short-lived access token. Req 116: the token is never stored.
export async function exchangeGoogleCode(code) {
  const { clientId, clientSecret, redirectUri } = getConfig();
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });
  if (!response.ok) throw new AppError(502, 'Google did not accept the sign-in. Please try again', { code: 'GOOGLE_SIGN_IN_FAILED' });

  const { access_token: accessToken, scope = '' } = await response.json();
  // Google lets the student untick permissions on the consent page
  if (!scope.split(' ').includes(GOOGLE_CALENDAR_SCOPE)) {
    throw new AppError(403, 'Please allow Diwan to manage your calendar events to sync your schedule', {
      code: 'CALENDAR_PERMISSION_DENIED',
    });
  }
  return accessToken;
}

// Creates or updates every event, then deletes Diwan events of this schedule that are no longer in it
export async function syncGoogleEvents(accessToken, scheduleId, events) {
  const call = (path, options = {}) => fetch(`${EVENTS_URL}${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
  });

  for (const event of events) {
    // Update first; "confirmed" restores an event the student deleted in Google
    let response = await call(`/${event.id}`, { method: 'PUT', body: JSON.stringify({ ...event, status: 'confirmed' }) });
    if (response.status === 404) response = await call('', { method: 'POST', body: JSON.stringify(event) });
    if (!response.ok) throw googleFailed();
  }

  const query = new URLSearchParams({ privateExtendedProperty: `diwanScheduleId=${scheduleId}`, maxResults: '2500' });
  const listed = await call(`?${query}`);
  if (!listed.ok) throw googleFailed();
  const { items = [] } = await listed.json();

  const keep = new Set(events.map((event) => event.id));
  const stale = items.filter((item) => !keep.has(item.id));
  for (const { id } of stale) {
    const response = await call(`/${id}`, { method: 'DELETE' });
    // 404/410: already gone, which is what we want
    if (!response.ok && response.status !== 404 && response.status !== 410) throw googleFailed();
  }

  return { synced: events.length, removed: stale.length };
}
