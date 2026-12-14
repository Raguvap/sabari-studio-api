import HttpError from './HttpError.js';

const IST_OFFSET_MINUTES = 330;
const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function istDateStart(dateString) {
  if (!DATE_PATTERN.test(dateString || '')) throw new HttpError(400, 'Dates must use YYYY-MM-DD format.');
  const date = new Date(`${dateString}T00:00:00+05:30`);
  if (!Number.isFinite(date.getTime()) || new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(date) !== dateString) {
    throw new HttpError(400, 'Enter a valid calendar date.');
  }
  return date;
}

export function istNextDateStart(dateString) {
  return new Date(istDateStart(dateString).getTime() + DAY_MS);
}

export function istMonthRange(year, month) {
  const start = new Date(Date.UTC(year, month - 1, 1) - IST_OFFSET_MINUTES * 60 * 1000);
  const end = new Date(Date.UTC(year, month, 1) - IST_OFFSET_MINUTES * 60 * 1000);
  return { start, end };
}

export function istYearRange(year) {
  return {
    start: new Date(Date.UTC(year, 0, 1) - IST_OFFSET_MINUTES * 60 * 1000),
    end: new Date(Date.UTC(year + 1, 0, 1) - IST_OFFSET_MINUTES * 60 * 1000),
  };
}

export function currentIstDateParts(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  return Object.fromEntries(parts.filter((part) => part.type !== 'literal').map(({ type, value }) => [type, Number(value)]));
}

