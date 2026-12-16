import Payment from '../models/Payment.js';
import Frame from '../models/Frame.js';
import HttpError from '../utils/HttpError.js';
import { istDateStart } from '../utils/istDates.js';
import { calculateBalanceCollection, calculateFrameOrder, calculateFramePayment } from '../utils/framePayment.js';
import { buildPaymentFilter, buildPaymentReportFilter, getSort } from '../utils/paymentFilters.js';

async function framePaymentFields(frameId, amountReceived, currentPayment = null, frameAmount) {
  const frame = await Frame.findById(frameId);
  if (!frame) throw new HttpError(404, 'The selected frame size no longer exists.');
  const isCurrentFrame = currentPayment?.frameId?.toString() === frame._id.toString();
  if (frame.status !== 'Active' && !isCurrentFrame) {
    throw new HttpError(400, 'Only active frame sizes can be selected for a payment.');
  }
  const savedFrameAmount = isCurrentFrame ? currentPayment.frameAmount : frame.frameAmount;
  const paymentFrameAmount = frameAmount ?? savedFrameAmount;
  const calculation = calculateFramePayment(paymentFrameAmount, amountReceived);
  return {
    frameId: frame._id,
    frameSize: frame.frameSize,
    frameAmount: paymentFrameAmount,
    amount: calculation.amountReceived,
    amountReceived: calculation.amountReceived,
    balanceAmount: calculation.balanceAmount,
    paymentStatus: calculation.paymentStatus,
  };
}

export async function frameOrderPaymentFields(selections, amountReceived, currentPayment = null) {
  if (!Array.isArray(selections) || selections.length === 0) {
    throw new HttpError(400, 'Select at least one frame size.');
  }
  const frameIds = selections.map((selection) => selection.frameId?.toString());
  if (frameIds.some((frameId) => !frameId) || new Set(frameIds.map((id) => id.toLowerCase())).size !== frameIds.length) {
    throw new HttpError(400, 'Choose each frame size only once.');
  }
  const frameDocuments = await Frame.find({ _id: { $in: frameIds } });
  if (frameDocuments.length !== frameIds.length) {
    throw new HttpError(404, 'One or more selected frame sizes no longer exist.');
  }
  const framesById = new Map(frameDocuments.map((frame) => [frame._id.toString(), frame]));
  const currentFrameIds = new Set([
    ...(currentPayment?.frames || []).map((frame) => frame.frameId?.toString()),
    currentPayment?.frameId?.toString(),
  ].filter(Boolean));
  const resolvedSelections = selections.map((selection) => {
    const frame = framesById.get(selection.frameId.toString());
    if (frame.status !== 'Active' && !currentFrameIds.has(frame._id.toString())) {
      throw new HttpError(400, 'Only active frame sizes can be selected for a payment.');
    }
    const savedFrame = currentPayment?.frames?.find((entry) => entry.frameId?.toString() === frame._id.toString());
    return {
      frameId: frame._id,
      frameSize: frame.frameSize,
      frameAmount: selection.frameAmount ?? savedFrame?.frameAmount ?? frame.frameAmount,
      quantity: selection.quantity,
    };
  });
  const order = calculateFrameOrder(resolvedSelections);
  const calculation = calculateFramePayment(order.frameAmount, amountReceived);
  const singleFrame = order.frames.length === 1 ? order.frames[0] : null;
  return {
    frames: order.frames,
    frameId: singleFrame?.frameId,
    frameSize: singleFrame?.frameSize,
    frameAmount: order.frameAmount,
    amount: calculation.amountReceived,
    amountReceived: calculation.amountReceived,
    balanceAmount: calculation.balanceAmount,
    paymentStatus: calculation.paymentStatus,
  };
}

export async function createPayment(req, res) {
  const idempotencyKey = req.get('Idempotency-Key');
  if (idempotencyKey) {
    const existing = await Payment.findOne({ idempotencyKey }).select('+idempotencyKey');
    if (existing) return res.json({ payment: existing });
  }
  try {
    const frameFields = Array.isArray(req.body.frames)
      ? await frameOrderPaymentFields(req.body.frames, req.body.amountReceived)
      : req.body.frameId
        ? await framePaymentFields(req.body.frameId, req.body.amountReceived, null, req.body.frameAmount)
        : { amount: req.body.amount };
    const payment = await Payment.create({
      customerName: req.body.customerName.trim(),
      villageName: req.body.villageName?.trim() || '',
      contactNumber: req.body.contactNumber?.trim() || undefined,
      ...frameFields,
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

export async function getPaymentReport(req, res) {
  const filter = buildPaymentReportFilter(req.query);
  const payments = await Payment.find(filter).sort({ paymentDate: -1, _id: -1 }).lean();
  res.json({
    payments,
    summary: summarizePaymentReport(payments),
  });
}

function amountInPaise(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? Math.round((amount + Number.EPSILON) * 100) : 0;
}

export function summarizePaymentReport(payments) {
  const totals = {
    totalTransactions: 0,
    frameAmount: 0,
    receivedAmount: 0,
    balanceAmount: 0,
    paidTransactions: 0,
    pendingTransactions: 0,
    deliveredTransactions: 0,
    onProgressTransactions: 0,
  };
  for (const payment of payments) {
    const received = payment.amountReceived ?? payment.amount ?? 0;
    const balance = payment.balanceAmount ?? 0;
    totals.totalTransactions += 1;
    totals.frameAmount += payment.frameAmount == null
      ? amountInPaise(received) + amountInPaise(balance)
      : amountInPaise(payment.frameAmount);
    totals.receivedAmount += amountInPaise(received);
    totals.balanceAmount += amountInPaise(balance);
    if (payment.paymentStatus === 'Paid') totals.paidTransactions += 1;
    if (payment.paymentStatus === 'Pending') totals.pendingTransactions += 1;
    const deliveryStatus = payment.deliveryStatus || 'On Progress';
    if (deliveryStatus === 'Delivered') totals.deliveredTransactions += 1;
    if (deliveryStatus === 'On Progress') totals.onProgressTransactions += 1;
  }
  return {
    totalTransactions: totals.totalTransactions,
    totalFrameAmount: totals.frameAmount / 100,
    totalReceivedAmount: totals.receivedAmount / 100,
    totalBalanceAmount: totals.balanceAmount / 100,
    paidTransactions: totals.paidTransactions,
    pendingTransactions: totals.pendingTransactions,
    deliveredTransactions: totals.deliveredTransactions,
    onProgressTransactions: totals.onProgressTransactions,
  };
}

export async function getPayment(req, res) {
  const payment = await Payment.findById(req.params.id).lean();
  if (!payment) throw new HttpError(404, 'Payment record not found.');
  res.json({ payment });
}

export async function updatePayment(req, res) {
  const payment = await Payment.findById(req.params.id);
  if (!payment) throw new HttpError(404, 'Payment record not found.');
  const frameId = req.body.frameId || payment.frameId?.toString();
  const hasFrameOrder = Array.isArray(req.body.frames) || Boolean(payment.frames?.length);
  const frameFields = Array.isArray(req.body.frames)
    ? await frameOrderPaymentFields(req.body.frames, req.body.amountReceived, payment)
    : payment.frames?.length
      ? await frameOrderPaymentFields(
        payment.frames.map((frame) => ({
          frameId: frame.frameId,
          frameAmount: frame.frameAmount,
          quantity: frame.quantity,
        })),
        req.body.amountReceived ?? req.body.amount ?? payment.amountReceived,
        payment,
      )
      : frameId
        ? await framePaymentFields(
          frameId,
          req.body.frameId ? req.body.amountReceived : req.body.amount,
          payment,
          req.body.frameAmount,
        )
        : { amount: req.body.amount };
  Object.assign(payment, {
    customerName: req.body.customerName.trim(),
    villageName: req.body.villageName === undefined
      ? (payment.villageName || '')
      : (req.body.villageName?.trim() || ''),
    contactNumber: req.body.contactNumber === undefined
      ? payment.contactNumber
      : (req.body.contactNumber?.trim() || undefined),
    ...frameFields,
    paymentMode: req.body.paymentMode,
    paymentDate: istDateStart(req.body.paymentDate),
    notes: req.body.notes?.trim() || '',
  });
  if (!frameId && !hasFrameOrder) {
    payment.frames = undefined;
    payment.frameId = undefined;
    payment.frameSize = undefined;
    payment.frameAmount = undefined;
    payment.amountReceived = undefined;
    payment.balanceAmount = undefined;
    payment.paymentStatus = undefined;
  }
  await payment.save();
  res.json({ payment });
}

export async function collectPayment(req, res) {
  const payment = await Payment.findById(req.params.id);
  if (!payment) throw new HttpError(404, 'Payment record not found.');
  if (payment.paymentStatus !== 'Pending') {
    throw new HttpError(409, 'Only pending payments can receive another balance collection.');
  }
  if (payment.frameAmount == null || payment.balanceAmount == null) {
    throw new HttpError(400, 'This payment does not have a frame balance to collect.');
  }
  const currentAmountReceived = payment.amountReceived
    ?? (Number(payment.frameAmount) - Number(payment.balanceAmount));
  const currentCalculation = calculateFramePayment(payment.frameAmount, currentAmountReceived);
  if (Math.round(Number(payment.balanceAmount) * 100) !== Math.round(currentCalculation.balanceAmount * 100)) {
    throw new HttpError(409, 'The saved payment balance is inconsistent. Refresh the payment and try again.');
  }
  const calculation = calculateBalanceCollection(
    payment.frameAmount,
    currentAmountReceived,
    req.body.balanceAmountReceived,
  );
  const updatedPayment = await Payment.findOneAndUpdate({
    _id: payment._id,
    paymentStatus: 'Pending',
    frameAmount: payment.frameAmount,
    balanceAmount: payment.balanceAmount,
    amountReceived: payment.amountReceived ?? null,
  }, {
    $set: {
      amountReceived: calculation.amountReceived,
      balanceAmount: calculation.balanceAmount,
      paymentStatus: calculation.paymentStatus,
    },
  }, { new: true, runValidators: true });
  if (!updatedPayment) {
    throw new HttpError(409, 'This payment changed while you were collecting its balance. Refresh and try again.');
  }
  res.json({ payment: updatedPayment });
}

export function getDeliveredFrameCount(payment) {
  if (payment.frames?.length) {
    return payment.frames.reduce((count, frame) => {
      if (!Number.isSafeInteger(frame.quantity) || frame.quantity < 1) {
        throw new HttpError(409, 'The saved frame quantities are invalid. Review this payment before confirming delivery.');
      }
      const nextCount = count + frame.quantity;
      if (!Number.isSafeInteger(nextCount)) {
        throw new HttpError(409, 'The saved frame count is too large to confirm delivery.');
      }
      return nextCount;
    }, 0);
  }
  return payment.frameId || payment.frameSize ? 1 : 0;
}

export async function confirmDelivery(req, res) {
  const payment = await Payment.findById(req.params.id);
  if (!payment) throw new HttpError(404, 'Payment record not found.');
  if (payment.deliveryStatus === 'Delivered') {
    throw new HttpError(409, 'Delivery has already been confirmed for this payment.');
  }
  const deliveryDate = istDateStart(req.body.deliveryDate);
  const deliveredCount = getDeliveredFrameCount(payment);
  const updatedPayment = await Payment.findOneAndUpdate({
    _id: payment._id,
    deliveryStatus: { $ne: 'Delivered' },
  }, {
    $set: { deliveryStatus: 'Delivered', deliveryDate, deliveredCount },
  }, { new: true, runValidators: true });
  if (!updatedPayment) {
    throw new HttpError(409, 'Delivery was confirmed by another request. Refresh the payment and try again.');
  }
  res.json({ payment: updatedPayment });
}

export async function undoDelivery(req, res) {
  const updatedPayment = await Payment.findOneAndUpdate({
    _id: req.params.id,
    deliveryStatus: 'Delivered',
  }, {
    $set: { deliveryStatus: 'On Progress' },
    $unset: { deliveryDate: '' },
  }, { new: true, runValidators: true });
  if (!updatedPayment) {
    throw new HttpError(409, 'Only delivered orders can be changed back to In Progress. Refresh the payment and try again.');
  }
  res.json({ payment: updatedPayment });
}

export async function deletePayment(req, res) {
  const payment = await Payment.findByIdAndDelete(req.params.id);
  if (!payment) throw new HttpError(404, 'Payment record not found.');
  res.json({ message: 'Payment record deleted.' });
}

export function summaryFrom(rows) {
  const row = rows[0] || {};
  return {
    revenue: row.revenue || 0,
    frameAmount: row.frameAmount ?? row.revenue ?? 0,
    receivedAmount: row.receivedAmount ?? row.revenue ?? 0,
    balanceAmount: row.balanceAmount || 0,
    transactionCount: row.transactionCount || 0,
    paidTransactionCount: row.paidTransactionCount || 0,
    pendingTransactionCount: row.pendingTransactionCount || 0,
    deliveredTransactionCount: row.deliveredTransactionCount || 0,
    onProgressTransactionCount: row.onProgressTransactionCount || 0,
    customerCount: row.customers?.length || 0,
  };
}

export function buildDashboardSummaryPipeline(filter) {
  return [
    { $match: filter },
    { $group: {
      _id: null,
      revenue: { $sum: '$amount' },
      frameAmount: { $sum: { $ifNull: ['$frameAmount', {
        $add: [
          { $ifNull: ['$amountReceived', '$amount'] },
          { $ifNull: ['$balanceAmount', 0] },
        ],
      }] } },
      receivedAmount: { $sum: { $ifNull: ['$amountReceived', '$amount'] } },
      balanceAmount: { $sum: { $ifNull: ['$balanceAmount', 0] } },
      transactionCount: { $sum: 1 },
      paidTransactionCount: { $sum: { $cond: [{ $eq: [{ $ifNull: ['$paymentStatus', ''] }, 'Paid'] }, 1, 0] } },
      pendingTransactionCount: { $sum: { $cond: [{ $eq: [{ $ifNull: ['$paymentStatus', ''] }, 'Pending'] }, 1, 0] } },
      deliveredTransactionCount: { $sum: { $cond: [{ $eq: ['$deliveryStatus', 'Delivered'] }, 1, 0] } },
      onProgressTransactionCount: { $sum: { $cond: [{ $eq: [{ $ifNull: ['$deliveryStatus', 'On Progress'] }, 'On Progress'] }, 1, 0] } },
      customers: { $addToSet: { $toLower: { $trim: { input: '$customerName' } } } },
    } },
  ];
}

export async function getDashboardSummary(req, res) {
  const filteredFilter = buildPaymentFilter(req.query);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const todayFilter = buildPaymentFilter({ ...req.query, month: undefined, year: undefined, from: today, to: today });
  const [lifetime, filtered, todayRows] = await Promise.all([
    Payment.aggregate(buildDashboardSummaryPipeline({})),
    Payment.aggregate(buildDashboardSummaryPipeline(filteredFilter)),
    Payment.aggregate(buildDashboardSummaryPipeline(todayFilter)),
  ]);
  const filteredSummary = summaryFrom(filtered);
  res.json({
    summary: {
      totalRevenue: summaryFrom(lifetime).revenue,
      filteredRevenue: filteredSummary.receivedAmount,
      monthRevenue: filteredSummary.receivedAmount,
      todayRevenue: summaryFrom(todayRows).receivedAmount,
      totalFrameAmount: filteredSummary.frameAmount,
      totalReceivedAmount: filteredSummary.receivedAmount,
      totalBalanceAmount: filteredSummary.balanceAmount,
      transactionCount: filteredSummary.transactionCount,
      paidTransactionCount: filteredSummary.paidTransactionCount,
      pendingTransactionCount: filteredSummary.pendingTransactionCount,
      deliveredTransactionCount: filteredSummary.deliveredTransactionCount,
      onProgressTransactionCount: filteredSummary.onProgressTransactionCount,
      customerCount: filteredSummary.customerCount,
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
    { $sort: { paymentDate: 1, _id: 1 } },
    { $group: {
      _id: { $toLower: { $trim: { input: '$customerName' } } },
      name: { $last: '$customerName' },
      villageName: { $last: '$villageName' },
      contactNumber: { $last: '$contactNumber' },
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

