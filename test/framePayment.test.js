import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDashboardSummaryPipeline, frameOrderPaymentFields, summaryFrom } from '../src/controllers/paymentController.js';
import { listActiveFrames, listFrames } from '../src/controllers/frameController.js';
import Frame from '../src/models/Frame.js';
import { calculateBalanceCollection, calculateFrameOrder, calculateFramePayment } from '../src/utils/framePayment.js';
import { compareFrameSizes, normalizeFrameSize } from '../src/utils/frameSize.js';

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

test('calculates independent frame subtotals and the order total', () => {
  const order = calculateFrameOrder([
    { frameId: 'frame-a', frameSize: '6x4', frameAmount: 200, quantity: 2 },
    { frameId: 'frame-b', frameSize: '8x6', frameAmount: 300, quantity: 3 },
    { frameId: 'frame-c', frameSize: '10x8', frameAmount: 400, quantity: 1 },
  ]);
  assert.deepEqual(order.frames.map(({ frameSize, frameAmount, quantity, subtotal }) => ({
    frameSize, frameAmount, quantity, subtotal,
  })), [
    { frameSize: '6x4', frameAmount: 200, quantity: 2, subtotal: 400 },
    { frameSize: '8x6', frameAmount: 300, quantity: 3, subtotal: 900 },
    { frameSize: '10x8', frameAmount: 400, quantity: 1, subtotal: 400 },
  ]);
  assert.equal(order.frameAmount, 1700);
  assert.deepEqual(calculateFramePayment(order.frameAmount, 1000), {
    amountReceived: 1000,
    balanceAmount: 700,
    paymentStatus: 'Pending',
  });
  assert.deepEqual(calculateFramePayment(order.frameAmount, 1700), {
    amountReceived: 1700,
    balanceAmount: 0,
    paymentStatus: 'Paid',
  });
});

test('uses payment-level frame prices and preserves saved prices on edit', async () => {
  const frameId = '507f1f77bcf86cd799439011';
  const frame = {
    _id: { toString: () => frameId },
    frameSize: '20x16',
    frameAmount: 1600,
    status: 'Active',
  };
  const findFrames = Frame.find;
  Frame.find = async () => [frame];
  try {
    const newOrder = await frameOrderPaymentFields([
      { frameId, frameAmount: 1500, quantity: 2 },
    ], 2500);
    assert.deepEqual(newOrder.frames.map(({ frameAmount, quantity, subtotal }) => ({
      frameAmount, quantity, subtotal,
    })), [{ frameAmount: 1500, quantity: 2, subtotal: 3000 }]);
    assert.equal(newOrder.frameAmount, 3000);
    assert.equal(newOrder.balanceAmount, 500);
    assert.equal(frame.frameAmount, 1600);

    const editedOrder = await frameOrderPaymentFields([
      { frameId, quantity: 2 },
    ], 2500, {
      frames: [{ frameId: { toString: () => frameId }, frameAmount: 1400 }],
    });
    assert.equal(editedOrder.frames[0].frameAmount, 1400);
    assert.equal(editedOrder.frames[0].subtotal, 2800);
    assert.equal(editedOrder.balanceAmount, 300);
  } finally {
    Frame.find = findFrames;
  }
});

test('rejects empty frame orders, duplicate frames, and invalid quantities', () => {
  assert.throws(() => calculateFrameOrder([]), /Select at least one frame size/);
  const frame = { frameId: 'frame-a', frameSize: '6x4', frameAmount: 200, quantity: 1 };
  assert.throws(() => calculateFrameOrder([frame, frame]), /only be selected once/);
  assert.throws(() => calculateFrameOrder([{ ...frame, quantity: 0 }]), /positive whole number/);
  assert.throws(() => calculateFrameOrder([{ ...frame, quantity: 1.5 }]), /positive whole number/);
  assert.throws(() => calculateFrameOrder([{ ...frame, quantity: -1 }]), /positive whole number/);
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

test('sorts frame sizes in the requested ascending order', () => {
  const frameSizes = ['24x16', 'A4', '12x10', '6x4', '20x30', '12x8', '15x12', '8x6', '10x8', '20x16', '12x18', '15x10'];
  assert.deepEqual(frameSizes.sort(compareFrameSizes), [
    'A4', '6x4', '8x6', '10x8', '12x8', '12x10',
    '12x18', '15x10', '15x12', '20x16', '20x30', '24x16',
  ]);
});

test('sorts both frame list endpoints for payment form clients', async () => {
  const unsortedFrames = ['10x8', '12x10', '12x18', '12x8', '15x10', '15x12', '20x16', '20x30', '24x16', '6x4', '8x6', 'A4']
    .map((frameSize) => ({ frameSize }));
  const expectedOrder = ['A4', '6x4', '8x6', '10x8', '12x8', '12x10', '12x18', '15x10', '15x12', '20x16', '20x30', '24x16'];
  const originalFind = Frame.find;
  Frame.find = () => ({ lean: async () => unsortedFrames.map((frame) => ({ ...frame })) });
  const responses = [];
  const res = { json: (payload) => responses.push(payload) };

  try {
    await listFrames({ query: {} }, res);
    await listActiveFrames({}, res);
  } finally {
    Frame.find = originalFind;
  }

  for (const response of responses) {
    assert.deepEqual(response.frames.map(({ frameSize }) => frameSize), expectedOrder);
    assert.equal(response.total, expectedOrder.length);
  }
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
