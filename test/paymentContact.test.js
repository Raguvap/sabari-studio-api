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
