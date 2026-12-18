const DAY = 86_400_000;
const pad = (n) => String(n).padStart(2, '0');

export const toDateString = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const today = () => toDateString(new Date());

/** Calendar dates are parsed as local midnight so they never shift by a day. */
export const parseDate = (value) => (value.length === 10 ? new Date(`${value}T00:00:00`) : new Date(value));

export function addDays(value, days) {
  const date = parseDate(value);
  date.setDate(date.getDate() + days);
  return toDateString(date);
}
export const daysUntil = (value) => Math.round((parseDate(value) - parseDate(today())) / DAY);

export const formatDate = (value) =>
  value ? parseDate(value).toLocaleDateString('en-CA', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Not set';
export const formatShortDate = (value) =>
  parseDate(value).toLocaleDateString('en-CA', { day: 'numeric', month: 'short' });

export function formatDue(value) {
  const days = daysUntil(value);
  if (days < -1) return `${-days} days late`;
  if (days === -1) return '1 day late';
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  if (days <= 14) return `Due in ${days} days`;
  return `Due ${formatShortDate(value)}`;
}

export function formatRelative(value) {
  const minutes = Math.round((Date.now() - new Date(value)) / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.round(minutes / 60)} hr ago`;
  const days = Math.round(minutes / 1440);
  if (days === 1) return 'Yesterday';
  return days < 7 ? `${days} days ago` : formatDate(value);
}

/** The same, for use inside a sentence: "yesterday", but still "9 Nov 2026". */
export const formatRelativeInline = (value) => formatRelative(value).replace(/^(Just|Yesterday)/, (word) => word.toLowerCase());

export function formatDayHeading(value) {
  const days = daysUntil(toDateString(new Date(value)));
  if (days === 0) return 'Today';
  if (days === -1) return 'Yesterday';
  return new Date(value).toLocaleDateString('en-CA', { weekday: 'long', day: 'numeric', month: 'long' });
}
