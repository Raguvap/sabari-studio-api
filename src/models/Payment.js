import mongoose from 'mongoose';

export const PAYMENT_MODES = ['Cash', 'GPay', 'PhonePe', 'Paytm', 'Bank Transfer', 'Card', 'Other'];

const paymentSchema = new mongoose.Schema({
  customerName: { type: String, required: true, trim: true, minlength: 2, maxlength: 120, index: true },
  amount: { type: Number, required: true, min: 0.01, max: 999999999 },
  paymentMode: { type: String, required: true, enum: PAYMENT_MODES, index: true },
  paymentDate: { type: Date, required: true, index: true },
  notes: { type: String, trim: true, maxlength: 1000, default: '' },
  idempotencyKey: { type: String, select: false },
}, { timestamps: true });

paymentSchema.index({ paymentDate: -1, createdAt: -1 });
paymentSchema.index({ customerName: 1, paymentDate: -1 });
paymentSchema.index({ idempotencyKey: 1 }, { unique: true, sparse: true });

export default mongoose.models.Payment || mongoose.model('Payment', paymentSchema);
