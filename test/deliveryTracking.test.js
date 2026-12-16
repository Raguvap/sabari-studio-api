import test from 'node:test';
import assert from 'node:assert/strict';
import Payment from '../src/models/Payment.js';
import {
  buildDashboardSummaryPipeline,
  getDeliveredFrameCount,
  summaryFrom,
  undoDelivery,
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

test('undo delivery changes only delivery status and clears its date', async () => {
  const findOneAndUpdate = Payment.findOneAndUpdate;
  const deliveredPayment = {
    _id: 'payment-id',
    deliveryStatus: 'On Progress',
    deliveryDate: undefined,
    paymentStatus: 'Pending',
    amountReceived: 50,
    balanceAmount: 50,
  };
  let updateArguments;
  Payment.findOneAndUpdate = async (...args) => {
    updateArguments = args;
    return deliveredPayment;
  };
  try {
    let response;
    await undoDelivery({ params: { id: 'payment-id' } }, {
      json(value) { response = value; },
    });
    assert.deepEqual(updateArguments, [
      { _id: 'payment-id', deliveryStatus: 'Delivered' },
      { $set: { deliveryStatus: 'On Progress' }, $unset: { deliveryDate: '' } },
      { new: true, runValidators: true },
    ]);
    assert.equal(response.payment.paymentStatus, 'Pending');
    assert.equal(response.payment.amountReceived, 50);
    assert.equal(response.payment.balanceAmount, 50);
  } finally {
    Payment.findOneAndUpdate = findOneAndUpdate;
  }
});

test('undo delivery rejects orders that are no longer delivered', async () => {
  const findOneAndUpdate = Payment.findOneAndUpdate;
  Payment.findOneAndUpdate = async () => null;
  try {
    await assert.rejects(
      undoDelivery({ params: { id: 'payment-id' } }, { json() {} }),
      (error) => error.status === 409 && /Only delivered orders/.test(error.message),
    );
  } finally {
    Payment.findOneAndUpdate = findOneAndUpdate;
  }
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
