import test from 'node:test';
import assert from 'node:assert/strict';
import Payment from '../src/models/Payment.js';
import { buildPaymentFilter } from '../src/utils/paymentFilters.js';

const paymentFields = {
  customerName: 'Customer Name',
  amount: 100,
  paymentMode: 'Cash',
  paymentDate: new Date('2026-12-14T00:00:00.000Z'),
};

test('stores trimmed village names and valid 10-digit Indian contact numbers', async () => {
  const payment = new Payment({
    ...paymentFields,
    villageName: '  Kovilpatti  ',
    contactNumber: '9876543210',
  });
  await payment.validate();
  assert.equal(payment.villageName, 'Kovilpatti');
  assert.equal(payment.contactNumber, '9876543210');
});

test('keeps new contact details optional for existing payment records', async () => {
  const payment = new Payment(paymentFields);
  await payment.validate();
  assert.equal(payment.villageName, '');
  assert.equal(payment.contactNumber, undefined);
});

test('rejects invalid Indian contact numbers', async () => {
  for (const contactNumber of ['12345', '1234567890', '98765432101']) {
    const payment = new Payment({ ...paymentFields, contactNumber });
    await assert.rejects(payment.validate(), (error) => Boolean(error.errors.contactNumber));
  }
});

test('validates and stores multiple frame lines on one payment', async () => {
  const payment = new Payment({
    ...paymentFields,
    amount: 1000,
    frames: [
      { frameId: '64b000000000000000000001', frameSize: '6x4', frameAmount: 200, quantity: 2, subtotal: 400 },
      { frameId: '64b000000000000000000002', frameSize: '8x6', frameAmount: 300, quantity: 3, subtotal: 900 },
    ],
    frameAmount: 1300,
    amountReceived: 1000,
    balanceAmount: 300,
    paymentStatus: 'Pending',
  });
  await payment.validate();
  assert.equal(payment.frames.length, 2);
  assert.equal(payment.frames[1].quantity, 3);
  assert.equal(payment.frames[1].subtotal, 900);
});

test('payment search matches customer, village, and contact number', () => {
  const filter = buildPaymentFilter({ customerName: 'Hari', search: '  kovil  ' });
  assert.equal(filter.customerName.source, '^Hari$');
  assert.equal(filter.customerName.flags, 'i');
  assert.equal(filter.$or.length, 3);
  assert.deepEqual(filter.$or.map((entry) => Object.keys(entry)[0]), [
    'customerName',
    'villageName',
    'contactNumber',
  ]);
  assert.equal(filter.$or[1].villageName.source, 'kovil');
  assert.equal(filter.$or[2].contactNumber.source, 'kovil');
});

test('payment list filter supports Paid and Pending status selection', () => {
  assert.deepEqual(buildPaymentFilter({ paymentStatus: 'Paid' }), { paymentStatus: 'Paid' });
  assert.deepEqual(buildPaymentFilter({ paymentStatus: 'Pending' }), { paymentStatus: 'Pending' });
});
