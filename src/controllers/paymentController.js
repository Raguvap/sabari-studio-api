import Payment from '../models/Payment.js';
import HttpError from '../utils/HttpError.js';
import { istDateStart } from '../utils/istDates.js';
import { buildPaymentFilter, getSort } from '../utils/paymentFilters.js';

export async function createPayment(req, res) {
  const idempotencyKey = req.get('Idempotency-Key');
  if (idempotencyKey) {
    const existing = await Payment.findOne({ idempotencyKey }).select('+idempotencyKey');
    if (existing) return res.json({ payment: existing });
  }
  try {
    const payment = await Payment.create({
      customerName: req.body.customerName.trim(),
      amount: req.body.amount,
      paymentMode: req.body.paymentMode,
      paymentDate: istDateStart(req.body.paymentDate),
      notes: req.body.notes?.trim() || '',
      ...(idempotencyKey ? { idempotencyKey } : {}),
    });
    return res.status(201).json({ payment });
  } catch (error) {
    if (idempotencyKey && error.code === 11000 && error.keyPattern?.idempotencyKey) {
      const existing = await Payment.findOne({ idempotencyKey }).select('+idempotencyKey');
      if (existing) return res.json({ payment: existing });
    }
    throw error;
  }
}

export async function listPayments(req, res) {
  const page = Number(req.query.page) || 1;
  const limit = Number(req.query.limit) || 20;
  const filter = buildPaymentFilter(req.query);
  const [payments, total] = await Promise.all([
    Payment.find(filter).sort(getSort(req.query)).skip((page - 1) * limit).limit(limit).lean(),
    Payment.countDocuments(filter),
  ]);
  res.json({ payments, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
}

export async function getPayment(req, res) {
  const payment = await Payment.findById(req.params.id).lean();
  if (!payment) throw new HttpError(404, 'Payment record not found.');
  res.json({ payment });
}

export async function updatePayment(req, res) {
  const payment = await Payment.findByIdAndUpdate(req.params.id, {
    $set: {
      customerName: req.body.customerName.trim(),
      amount: req.body.amount,
      paymentMode: req.body.paymentMode,
      paymentDate: istDateStart(req.body.paymentDate),
      notes: req.body.notes?.trim() || '',
    },
  }, { new: true, runValidators: true });
  if (!payment) throw new HttpError(404, 'Payment record not found.');
  res.json({ payment });
}

export async function deletePayment(req, res) {
  const payment = await Payment.findByIdAndDelete(req.params.id);
  if (!payment) throw new HttpError(404, 'Payment record not found.');
  res.json({ message: 'Payment record deleted.' });
}

function summaryFrom(rows) {
  const row = rows[0] || {};
  return {
    revenue: row.revenue || 0,
    transactionCount: row.transactionCount || 0,
    customerCount: row.customers?.length || 0,
  };
}

function summaryPipeline(filter) {
  return [
    { $match: filter },
    { $group: {
      _id: null,
      revenue: { $sum: '$amount' },
      transactionCount: { $sum: 1 },
      customers: { $addToSet: { $toLower: { $trim: { input: '$customerName' } } } },
    } },
  ];
}

export async function getDashboardSummary(req, res) {
  const filteredFilter = buildPaymentFilter(req.query);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const todayFilter = buildPaymentFilter({ ...req.query, month: undefined, year: undefined, from: today, to: today });
  const [lifetime, filtered, todayRows] = await Promise.all([
    Payment.aggregate(summaryPipeline({})),
    Payment.aggregate(summaryPipeline(filteredFilter)),
    Payment.aggregate(summaryPipeline(todayFilter)),
  ]);
  res.json({
    summary: {
      totalRevenue: summaryFrom(lifetime).revenue,
      filteredRevenue: summaryFrom(filtered).revenue,
      monthRevenue: summaryFrom(filtered).revenue,
      todayRevenue: summaryFrom(todayRows).revenue,
      transactionCount: summaryFrom(filtered).transactionCount,
      customerCount: summaryFrom(filtered).customerCount,
    },
  });
}

export async function getPaymentModes(req, res) {
  const breakdown = await Payment.aggregate([
    { $match: buildPaymentFilter(req.query) },
    { $group: { _id: '$paymentMode', total: { $sum: '$amount' }, count: { $sum: 1 } } },
  ]);
  res.json({ modes: breakdown });
}

export async function getMonthlyRevenue(req, res) {
  const year = Number(req.query.year);
  if (!Number.isInteger(year) || year < 2000 || year > 2200) throw new HttpError(400, 'Choose a valid year.');
  const start = new Date(Date.UTC(year, 0, 1) - 330 * 60 * 1000);
  const end = new Date(Date.UTC(year + 1, 0, 1) - 330 * 60 * 1000);
  const rows = await Payment.aggregate([
    { $match: { paymentDate: { $gte: start, $lt: end } } },
    { $group: {
      _id: { $month: { date: '$paymentDate', timezone: 'Asia/Kolkata' } },
      revenue: { $sum: '$amount' },
      transactions: { $sum: 1 },
    } },
    { $sort: { _id: 1 } },
  ]);
  const byMonth = new Map(rows.map((row) => [row._id, row]));
  res.json({
    year,
    months: Array.from({ length: 12 }, (_, index) => {
      const month = index + 1;
      const row = byMonth.get(month);
      return { month, revenue: row?.revenue || 0, transactions: row?.transactions || 0 };
    }),
  });
}

export async function listCustomers(req, res) {
  const pipeline = [
    { $group: {
      _id: { $toLower: { $trim: { input: '$customerName' } } },
      name: { $first: '$customerName' },
      totalPaid: { $sum: '$amount' },
      transactionCount: { $sum: 1 },
      lastPaymentDate: { $max: '$paymentDate' },
    } },
    ...(req.query.search ? [{ $match: { name: { $regex: req.query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } } }] : []),
    { $sort: { name: 1 } },
    { $limit: 1000 },
  ];
  const customers = await Payment.aggregate(pipeline);
  res.json({ customers, total: customers.length });
}

