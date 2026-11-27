import { ApiError, request } from './api.js';

const toQuery = (filters) => new URLSearchParams(
  Object.entries(filters).filter(([, value]) => value !== '' && value != null),
);

export function listScheduleActivities(user, filters, options) {
  if (filters.from && filters.to && filters.from > filters.to) {
    return Promise.reject(new ApiError('From date must be on or before to date.', 400));
  }
  return request(`/schedule-activity?${toQuery({ ...filters, page: filters.page || '1' })}`, options);
}

export function getStudentScheduleActivities(user, studentId, options) {
  return request(`/schedule-activity/students/${encodeURIComponent(studentId)}`, options);
}

export async function exportScheduleActivities(user, filters) {
  if (filters.from && filters.to && filters.from > filters.to) {
    throw new ApiError('From date must be on or before to date.', 400);
  }
  const response = await fetch(`/api/schedule-activity/export?${toQuery(filters)}`, { credentials: 'include' });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    if (response.status === 401) window.dispatchEvent(new Event('diwan:session-expired'));
    throw new ApiError(data?.message || `Request failed (${response.status}).`, response.status);
  }
  const name = response.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1] ?? 'diwan-schedule-activity.csv';
  const url = URL.createObjectURL(await response.blob());
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  link.click();
  URL.revokeObjectURL(url);
}
