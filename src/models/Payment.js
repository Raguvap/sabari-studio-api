import mongoose from 'mongoose';

export const PAYMENT_MODES = ['Cash', 'GPay', 'PhonePe', 'Paytm', 'Bank Transfer', 'Card', 'Other'];

const paymentFrameSchema = new mongoose.Schema({
  frameId: { type: mongoose.Schema.Types.ObjectId, ref: 'Frame', required: true },
  frameSize: { type: String, required: true, trim: true, maxlength: 60 },
  frameAmount: { type: Number, required: true, min: 0.01, max: 999999999 },
  quantity: {
    type: Number,
    required: true,
    min: 1,
    validate: { validator: Number.isSafeInteger, message: 'Frame count must be a positive whole number.' },
  },
  subtotal: { type: Number, required: true, min: 0.01, max: 999999999 },
}, { _id: false });

const paymentSchema = new mongoose.Schema({
  customerName: { type: String, required: true, trim: true, minlength: 2, maxlength: 120, index: true },
  villageName: { type: String, trim: true, maxlength: 120, default: '' },
  contactNumber: { type: String, trim: true, match: /^[6-9]\d{9}$/ },
  amount: { type: Number, required: true, min: 0, max: 999999999 },
  frames: { type: [paymentFrameSchema], default: undefined },
  frameId: { type: mongoose.Schema.Types.ObjectId, ref: 'Frame', index: true },
  frameSize: { type: String, trim: true, maxlength: 60 },
  frameAmount: { type: Number, min: 0.01, max: 999999999 },
  amountReceived: { type: Number, min: 0, max: 999999999 },
  balanceAmount: { type: Number, min: 0, max: 999999999 },
  paymentStatus: { type: String, enum: ['Paid', 'Pending'] },
  deliveryStatus: { type: String, enum: ['On Progress', 'Delivered'], default: 'On Progress' },
  deliveryDate: { type: Date },
  deliveredCount: {
    type: Number,
    min: 0,
    validate: { validator: Number.isSafeInteger, message: 'Delivered count must be a non-negative whole number.' },
  },
  paymentMode: { type: String, required: true, enum: PAYMENT_MODES, index: true },
  paymentDate: { type: Date, required: true, index: true },
  notes: { type: String, trim: true, maxlength: 1000, default: '' },
  idempotencyKey: { type: String, select: false },
}, { timestamps: true });

paymentSchema.index({ paymentDate: -1, createdAt: -1 });
paymentSchema.index({ customerName: 1, paymentDate: -1 });
paymentSchema.index({ idempotencyKey: 1 }, { unique: true, sparse: true });

export default mongoose.models.Payment || mongoose.model('Payment', paymentSchema);
