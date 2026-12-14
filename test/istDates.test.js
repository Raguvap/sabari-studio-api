import assert from 'node:assert/strict';
import test from 'node:test';
import Payment from '../src/models/Payment.js';
import { createPayment } from '../src/controllers/paymentController.js';
import { istDateStart, istMonthRange, istNextDateStart } from '../src/utils/istDates.js';
import { buildPaymentFilter } from '../src/utils/paymentFilters.js';

function stub(target, key, implementation) {
  const original = target[key];
  target[key] = implementation;
  return () => { target[key] = original; };
}

function response() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
  };
}

test('payment date starts at midnight in India, represented as UTC', () => {
  assert.equal(istDateStart('2026-12-01').toISOString(), '2026-11-30T18:30:00.000Z');
});

test('month boundaries use Asia/Kolkata calendar dates', () => {
  const { start, end } = istMonthRange(2026, 12);
  assert.equal(start.toISOString(), '2026-11-30T18:30:00.000Z');
  assert.equal(end.toISOString(), '2026-12-31T18:30:00.000Z');
});

test('date filters intersect with month filters and make the to-date inclusive', () => {
  const filter = buildPaymentFilter({ month: 12, year: 2026, from: '2026-12-03', to: '2026-12-10' });
  assert.equal(filter.paymentDate.$gte.toISOString(), '2026-12-02T18:30:00.000Z');
  assert.equal(filter.paymentDate.$lt.toISOString(), istNextDateStart('2026-12-10').toISOString());
});

test('invalid dates are rejected rather than silently shifted', () => {
  assert.throws(() => istDateStart('2026-02-30'), /valid calendar date/i);
});

test('all months for a selected year span exact IST calendar-year boundaries', () => {
  const filter = buildPaymentFilter({ year: 2026 });
  assert.equal(filter.paymentDate.$gte.toISOString(), '2025-12-31T18:30:00.000Z');
  assert.equal(filter.paymentDate.$lt.toISOString(), '2026-12-31T18:30:00.000Z');
});

test('date range filters reject a start date later than the end date', () => {
  assert.throws(() => buildPaymentFilter({ from: '2026-12-12', to: '2026-12-11' }), /start date must be on or before/i);
});

test('payment create retries with the same idempotency key return the existing record', async () => {
  const existing = { id: 'existing-payment', amount: 1250 };
  let created = false;
  const restores = [
    stub(Payment, 'findOne', () => ({ select: async () => existing })),
    stub(Payment, 'create', async () => { created = true; }),
  ];
  try {
    const res = response();
    await createPayment({
      get: () => 'retry-key-123456',
      body: { customerName: 'Test Customer', amount: 1250, paymentMode: 'Cash', paymentDate: '2026-12-02' },
    }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.payment, existing);
    assert.equal(created, false);
  } finally { restores.reverse().forEach((restore) => restore()); }
});

test('payment creation saves a date as IST midnight and associates its idempotency key', async () => {
  let created;
  const restores = [
    stub(Payment, 'findOne', () => ({ select: async () => null })),
    stub(Payment, 'create', async (value) => { created = value; return value; }),
  ];
  try {
    const res = response();
    await createPayment({
      get: () => 'create-key-123456',
      body: { customerName: '  Test Customer  ', amount: 1250, paymentMode: 'GPay', paymentDate: '2026-12-02', notes: '  Deposit  ' },
    }, res);
    assert.equal(res.statusCode, 201);
    assert.equal(created.customerName, 'Test Customer');
    assert.equal(created.notes, 'Deposit');
    assert.equal(created.paymentDate.toISOString(), '2026-12-01T18:30:00.000Z');
    assert.equal(created.idempotencyKey, 'create-key-123456');
  } finally { restores.reverse().forEach((restore) => restore()); }
});
