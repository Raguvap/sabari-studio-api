import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDashboardSummaryPipeline, summaryFrom } from '../src/controllers/paymentController.js';
import Frame from '../src/models/Frame.js';
import { calculateBalanceCollection, calculateFramePayment } from '../src/utils/framePayment.js';
import { normalizeFrameSize } from '../src/utils/frameSize.js';

test('calculates exact and partial frame payments in paise', () => {
  assert.deepEqual(calculateFramePayment(100, 100), {
    amountReceived: 100,
    balanceAmount: 0,
    paymentStatus: 'Paid',
  });
  assert.deepEqual(calculateFramePayment(150, 100), {
    amountReceived: 100,
    balanceAmount: 50,
    paymentStatus: 'Pending',
  });
  assert.deepEqual(calculateFramePayment(250, 149.99), {
    amountReceived: 149.99,
    balanceAmount: 100.01,
    paymentStatus: 'Pending',
  });
});

test('allows zero received and rejects invalid or excessive amounts', () => {
  assert.deepEqual(calculateFramePayment(100, 0), {
    amountReceived: 0,
    balanceAmount: 100,
    paymentStatus: 'Pending',
  });
  assert.throws(() => calculateFramePayment(100, -1), /Amount received must be a valid non-negative amount/);
  assert.throws(() => calculateFramePayment(100, 100.01), /cannot exceed the frame amount/);
  assert.throws(() => calculateFramePayment(100, 0.001), /at most two decimal places/);
});

test('calculates partial and full balance collections cumulatively', () => {
  const firstCollection = calculateBalanceCollection(1000, 600, 200);
  assert.deepEqual(firstCollection, {
    amountReceived: 800,
    balanceAmount: 200,
    paymentStatus: 'Pending',
  });
  const secondCollection = calculateBalanceCollection(1000, firstCollection.amountReceived, 100);
  assert.deepEqual(secondCollection, {
    amountReceived: 900,
    balanceAmount: 100,
    paymentStatus: 'Pending',
  });
  assert.deepEqual(calculateBalanceCollection(1000, secondCollection.amountReceived, 100), {
    amountReceived: 1000,
    balanceAmount: 0,
    paymentStatus: 'Paid',
  });
});

test('rejects zero, negative, over-balance, and fractional-cent collections', () => {
  assert.throws(() => calculateBalanceCollection(100, 50, 0), /must be greater than zero/);
  assert.throws(() => calculateBalanceCollection(100, 50, -1), /valid non-negative amount/);
  assert.throws(() => calculateBalanceCollection(100, 50, 50.01), /cannot exceed the current balance/);
  assert.throws(() => calculateBalanceCollection(100, 50, 10.001), /at most two decimal places/);
});

test('normalizes duplicate frame-size spellings', () => {
  assert.equal(normalizeFrameSize(' 4 × 6 '), '4x6');
  assert.equal(normalizeFrameSize('4 x 6'), '4x6');
  assert.equal(normalizeFrameSize('5 X 7'), '5x7');
});

test('frame documents store a normalized unique key and default to active', async () => {
  const frame = new Frame({ frameSize: '4 × 6', frameAmount: 100 });
  await frame.validate();
  assert.equal(frame.normalizedSize, '4x6');
  assert.equal(frame.status, 'Active');
});

test('dashboard summary aggregates received, balance, and frame totals with legacy fallbacks', () => {
  const pipeline = buildDashboardSummaryPipeline({ paymentDate: { $exists: true } });
  const group = pipeline[1].$group;
  assert.deepEqual(group.receivedAmount, { $sum: { $ifNull: ['$amountReceived', '$amount'] } });
  assert.deepEqual(group.balanceAmount, { $sum: { $ifNull: ['$balanceAmount', 0] } });
  assert.deepEqual(group.paidTransactionCount, {
    $sum: { $cond: [{ $eq: [{ $ifNull: ['$paymentStatus', ''] }, 'Paid'] }, 1, 0] },
  });
  assert.deepEqual(group.pendingTransactionCount, {
    $sum: { $cond: [{ $eq: [{ $ifNull: ['$paymentStatus', ''] }, 'Pending'] }, 1, 0] },
  });
  assert.deepEqual(group.frameAmount, { $sum: { $ifNull: ['$frameAmount', {
    $add: [
      { $ifNull: ['$amountReceived', '$amount'] },
      { $ifNull: ['$balanceAmount', 0] },
    ],
  }] } });
  assert.deepEqual(pipeline[0].$match, { paymentDate: { $exists: true } });
});

test('example dashboard totals reconcile frame, received, and balance amounts', () => {
  const rows = [
    { frameAmount: 400, amountReceived: 400 },
    { frameAmount: 500, amountReceived: 300 },
    { frameAmount: 600, amountReceived: 400 },
    { frameAmount: 200, amountReceived: 200 },
  ].map((row) => ({ ...row, ...calculateFramePayment(row.frameAmount, row.amountReceived) }));
  const totalFrameAmount = rows.reduce((total, row) => total + row.frameAmount, 0);
  const totalReceivedAmount = rows.reduce((total, row) => total + row.amountReceived, 0);
  const totalBalanceAmount = rows.reduce((total, row) => total + row.balanceAmount, 0);
  assert.equal(totalFrameAmount, 1700);
  assert.equal(totalReceivedAmount, 1300);
  assert.equal(totalBalanceAmount, 400);
  assert.equal(totalReceivedAmount + totalBalanceAmount, totalFrameAmount);
  assert.equal(rows.filter((row) => row.paymentStatus === 'Paid').length, 2);
  assert.equal(rows.filter((row) => row.paymentStatus === 'Pending').length, 2);
});

test('dashboard summary reads collection totals from received amounts', () => {
  const summary = summaryFrom([{
    revenue: 600,
    frameAmount: 600,
    receivedAmount: 150,
    balanceAmount: 450,
  }]);
  assert.equal(summary.frameAmount, 600);
  assert.equal(summary.receivedAmount, 150);
  assert.equal(summary.balanceAmount, 450);
});

test('dashboard status counts default to zero when no matching records exist', () => {
  const summary = summaryFrom([{
    paidTransactionCount: 2,
    pendingTransactionCount: 2,
  }]);
  assert.equal(summary.paidTransactionCount, 2);
  assert.equal(summary.pendingTransactionCount, 2);
  const legacySummary = summaryFrom([{}]);
  assert.equal(legacySummary.paidTransactionCount, 0);
  assert.equal(legacySummary.pendingTransactionCount, 0);
});
