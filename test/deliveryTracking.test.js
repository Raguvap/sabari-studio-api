import test from 'node:test';
import assert from 'node:assert/strict';
import Payment from '../src/models/Payment.js';
import {
  buildDashboardSummaryPipeline,
  getDeliveredFrameCount,
  summaryFrom,
} from '../src/controllers/paymentController.js';

test('delivery status defaults independently from payment status', () => {
  const pendingPayment = new Payment({ paymentStatus: 'Pending' });
  const paidPayment = new Payment({ paymentStatus: 'Paid' });
  assert.equal(pendingPayment.deliveryStatus, 'On Progress');
  assert.equal(pendingPayment.paymentStatus, 'Pending');
  assert.equal(paidPayment.deliveryStatus, 'On Progress');
  assert.equal(paidPayment.paymentStatus, 'Paid');
});

test('delivery fields reject unsupported statuses and non-integer counts', async () => {
  const payment = new Payment({
    customerName: 'Customer',
    amount: 100,
    paymentMode: 'Cash',
    paymentDate: new Date(),
    deliveryStatus: 'In Transit',
    deliveredCount: 1.5,
  });
  await assert.rejects(
    payment.validate(),
    (error) => Boolean(error.errors.deliveryStatus && error.errors.deliveredCount),
  );
});

test('delivered frame count is derived from saved frame quantities', () => {
  assert.equal(getDeliveredFrameCount({
    frames: [{ quantity: 2 }, { quantity: 3 }, { quantity: 1 }],
  }), 6);
  assert.equal(getDeliveredFrameCount({ frameId: 'legacy-frame', frameSize: '6x4' }), 1);
  assert.equal(getDeliveredFrameCount({}), 0);
  assert.throws(() => getDeliveredFrameCount({ frames: [{ quantity: 0 }] }), /saved frame quantities are invalid/);
});

test('dashboard delivery counts use transaction status and default missing status to On Progress', () => {
  const group = buildDashboardSummaryPipeline({ paymentDate: { $exists: true } })[1].$group;
  assert.deepEqual(group.deliveredTransactionCount, {
    $sum: { $cond: [{ $eq: ['$deliveryStatus', 'Delivered'] }, 1, 0] },
  });
  assert.deepEqual(group.onProgressTransactionCount, {
    $sum: { $cond: [{ $eq: [{ $ifNull: ['$deliveryStatus', 'On Progress'] }, 'On Progress'] }, 1, 0] },
  });
  const summary = summaryFrom([{ deliveredTransactionCount: 3, onProgressTransactionCount: 4 }]);
  assert.equal(summary.deliveredTransactionCount, 3);
  assert.equal(summary.onProgressTransactionCount, 4);
  const emptySummary = summaryFrom([{}]);
  assert.equal(emptySummary.deliveredTransactionCount, 0);
  assert.equal(emptySummary.onProgressTransactionCount, 0);
});
