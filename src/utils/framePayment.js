import HttpError from './HttpError.js';

function toMinorUnits(value, label) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || !Number.isSafeInteger(Math.round(amount * 100))) {
    throw new HttpError(400, `${label} must be a valid non-negative amount.`);
  }
  const minorUnits = Math.round(amount * 100);
  if (Math.abs(amount - minorUnits / 100) > 0.000001) {
    throw new HttpError(400, `${label} can have at most two decimal places.`);
  }
  return minorUnits;
}

export function calculateFramePayment(frameAmount, amountReceived) {
  const frameMinorUnits = toMinorUnits(frameAmount, 'Frame amount');
  const receivedMinorUnits = toMinorUnits(amountReceived, 'Amount received');
  if (frameMinorUnits <= 0) throw new HttpError(400, 'Frame amount must be greater than zero.');
  if (receivedMinorUnits > frameMinorUnits) {
    throw new HttpError(400, 'Amount received cannot exceed the frame amount.');
  }
  const balanceMinorUnits = frameMinorUnits - receivedMinorUnits;
  return {
    amountReceived: receivedMinorUnits / 100,
    balanceAmount: balanceMinorUnits / 100,
    paymentStatus: balanceMinorUnits === 0 ? 'Paid' : 'Pending',
  };
}
