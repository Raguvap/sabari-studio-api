import HttpError from './HttpError.js';
import { istDateStart, istMonthRange, istNextDateStart, istYearRange } from './istDates.js';

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildPaymentFilter(query, { includeDates = true } = {}) {
  const filter = {};
  if (query.paymentMode) filter.paymentMode = query.paymentMode;
  if (query.paymentStatus) filter.paymentStatus = query.paymentStatus;
  if (query.customerName) filter.customerName = new RegExp(`^${escapeRegex(query.customerName.trim())}$`, 'i');
  if (query.search) {
    const search = new RegExp(escapeRegex(query.search.trim()), 'i');
    filter.$or = [
      { customerName: search },
      { villageName: search },
      { contactNumber: search },
    ];
  }
  if (!includeDates) return filter;

  let start;
  let end;
  if (query.month) {
    const year = Number(query.year);
    const month = Number(query.month);
    if (!Number.isInteger(year) || year < 2000 || year > 2200 || !Number.isInteger(month) || month < 1 || month > 12) {
      throw new HttpError(400, 'Choose a valid month and year.');
    }
    ({ start, end } = istMonthRange(year, month));
  } else if (query.year) {
    const year = Number(query.year);
    if (!Number.isInteger(year) || year < 2000 || year > 2200) throw new HttpError(400, 'Choose a valid year.');
    ({ start, end } = istYearRange(year));
  }

  if (query.from) {
    const from = istDateStart(query.from);
    if (!start || from > start) start = from;
  }
  if (query.to) {
    const to = istNextDateStart(query.to);
    if (!end || to < end) end = to;
  }
  if (start && end && start >= end) throw new HttpError(400, 'The start date must be on or before the end date.');
  if (start || end) {
    filter.paymentDate = {};
    if (start) filter.paymentDate.$gte = start;
    if (end) filter.paymentDate.$lt = end;
  }
  return filter;
}

export function buildPaymentReportFilter(query) {
  const filter = {};
  const from = query.fromDate ? istDateStart(query.fromDate) : null;
  const to = query.toDate ? istNextDateStart(query.toDate) : null;
  if (from && to && from >= to) {
    throw new HttpError(400, 'From date must be on or before to date.');
  }
  if (from || to) {
    filter.paymentDate = {};
    if (from) filter.paymentDate.$gte = from;
    if (to) filter.paymentDate.$lt = to;
  }
  if (query.customerName?.trim()) {
    filter.customerName = new RegExp(escapeRegex(query.customerName.trim()), 'i');
  }
  if (query.paymentStatus) filter.paymentStatus = query.paymentStatus;
  if (query.deliveryStatus === 'Delivered') filter.deliveryStatus = 'Delivered';
  if (query.deliveryStatus === 'On Progress') {
    filter.$or = [
      { deliveryStatus: 'On Progress' },
      { deliveryStatus: { $exists: false } },
    ];
  }
  return filter;
}

export function getSort(query) {
  const allowed = {
    date_asc: { paymentDate: 1, _id: 1 },
    amount_asc: { amount: 1, _id: 1 },
    amount_desc: { amount: -1, _id: -1 },
    date_desc: { paymentDate: -1, _id: -1 },
  };
  return allowed[query.sort] || allowed.date_desc;
}

