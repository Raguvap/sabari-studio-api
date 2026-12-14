import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPaymentReportFilter } from '../src/utils/paymentFilters.js';
import { summarizePaymentReport } from '../src/controllers/paymentController.js';

test('builds report filters with inclusive payment-date bounds and partial customer matching', () => {
  const filter = buildPaymentReportFilter({
    fromDate: '2026-11-01',
    toDate: '2026-11-30',
    customerName: 'Arun K.',
    paymentStatus: 'Pending',
    deliveryStatus: 'Delivered',
  });
  assert.deepEqual(filter.paymentDate, {
    $gte: new Date('2026-10-31T18:30:00.000Z'),
    $lt: new Date('2026-11-30T18:30:00.000Z'),
  });
  assert.equal(filter.customerName.test('Customer Arun K. Kumar'), true);
  assert.equal(filter.customerName.test('Customer Arun Kx Kumar'), false);
  assert.equal(filter.paymentStatus, 'Pending');
  assert.equal(filter.deliveryStatus, 'Delivered');
});

test('treats missing delivery status as On Progress without mixing payment status', () => {
  const filter = buildPaymentReportFilter({
    paymentStatus: 'Paid',
    deliveryStatus: 'On Progress',
  });
  assert.equal(filter.paymentStatus, 'Paid');
  assert.deepEqual(filter.$or, [
    { deliveryStatus: 'On Progress' },
    { deliveryStatus: { $exists: false } },
  ]);
  assert.deepEqual(buildPaymentReportFilter({}), {});
});

test('rejects invalid report dates and reversed date ranges', () => {
  assert.throws(() => buildPaymentReportFilter({ fromDate: '2026-02-30' }), /valid calendar date/);
  assert.throws(() => buildPaymentReportFilter({
    fromDate: '2026-12-02',
    toDate: '2026-12-01',
  }), /on or before/);
});

test('summarizes only the matching transactions and treats legacy delivery as On Progress', () => {
  const summary = summarizePaymentReport([
    { frameAmount: 400, amountReceived: 400, balanceAmount: 0, paymentStatus: 'Paid' },
    { frameAmount: 500, amountReceived: 300, balanceAmount: 200, paymentStatus: 'Pending', deliveryStatus: 'Delivered' },
    { amount: 200, paymentStatus: 'Paid', deliveryStatus: 'On Progress' },
  ]);
  assert.deepEqual(summary, {
    totalTransactions: 3,
    totalFrameAmount: 1100,
    totalReceivedAmount: 900,
    totalBalanceAmount: 200,
    paidTransactions: 2,
    pendingTransactions: 1,
    deliveredTransactions: 1,
    onProgressTransactions: 2,
  });
});

test('returns zero summary values for an empty report result', () => {
  assert.deepEqual(summarizePaymentReport([]), {
    totalTransactions: 0,
    totalFrameAmount: 0,
    totalReceivedAmount: 0,
    totalBalanceAmount: 0,
    paidTransactions: 0,
    pendingTransactions: 0,
    deliveredTransactions: 0,
    onProgressTransactions: 0,
  });
});
