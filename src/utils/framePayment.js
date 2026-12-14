import HttpError from './HttpError.js';

const MAX_PAYMENT_MINOR_UNITS = 99999999900;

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

export function calculateFrameOrder(selectedFrames) {
  if (!Array.isArray(selectedFrames) || selectedFrames.length === 0) {
    throw new HttpError(400, 'Select at least one frame size.');
  }
  const seenFrameIds = new Set();
  let totalMinorUnits = 0;
  const frames = selectedFrames.map((selection) => {
    const frameId = selection?.frameId?.toString();
    if (!frameId) throw new HttpError(400, 'Choose a valid frame size.');
    const normalizedFrameId = frameId.toLowerCase();
    if (seenFrameIds.has(normalizedFrameId)) {
      throw new HttpError(400, 'A frame size can only be selected once.');
    }
    seenFrameIds.add(normalizedFrameId);

    const quantity = Number(selection.quantity);
    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
      throw new HttpError(400, 'Frame count must be a positive whole number.');
    }
    const frameAmountMinorUnits = toMinorUnits(selection.frameAmount, 'Frame amount');
    if (frameAmountMinorUnits <= 0) throw new HttpError(400, 'Frame amount must be greater than zero.');
    const subtotalMinorUnits = frameAmountMinorUnits * quantity;
    if (!Number.isSafeInteger(subtotalMinorUnits)) {
      throw new HttpError(400, 'Frame subtotal is too large.');
    }
    totalMinorUnits += subtotalMinorUnits;
    if (!Number.isSafeInteger(totalMinorUnits) || totalMinorUnits > MAX_PAYMENT_MINOR_UNITS) {
      throw new HttpError(400, 'Total frame amount exceeds the supported maximum.');
    }
    return {
      frameId: selection.frameId,
      frameSize: selection.frameSize,
      frameAmount: frameAmountMinorUnits / 100,
      quantity,
      subtotal: subtotalMinorUnits / 100,
    };
  });
  return { frames, frameAmount: totalMinorUnits / 100 };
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

export function calculateBalanceCollection(frameAmount, currentAmountReceived, balanceAmountReceived) {
  const current = calculateFramePayment(frameAmount, currentAmountReceived);
  const collectionMinorUnits = toMinorUnits(balanceAmountReceived, 'Balance amount received');
  if (collectionMinorUnits <= 0) {
    throw new HttpError(400, 'Balance amount received must be greater than zero.');
  }
  if (collectionMinorUnits > Math.round(current.balanceAmount * 100)) {
    throw new HttpError(400, 'Balance amount received cannot exceed the current balance.');
  }
  return calculateFramePayment(frameAmount, current.amountReceived + collectionMinorUnits / 100);
}
