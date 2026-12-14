import mongoose from 'mongoose';
import { normalizeFrameSize } from '../utils/frameSize.js';

export const FRAME_STATUSES = ['Active', 'Inactive'];

const frameSchema = new mongoose.Schema({
  frameSize: { type: String, required: true, trim: true, minlength: 1, maxlength: 60 },
  normalizedSize: { type: String, required: true, unique: true, select: false },
  frameAmount: { type: Number, required: true, min: 0.01, max: 999999999 },
  status: { type: String, enum: FRAME_STATUSES, default: 'Active', index: true },
}, { timestamps: true });

frameSchema.pre('validate', function setNormalizedSize() {
  if (this.frameSize) this.normalizedSize = normalizeFrameSize(this.frameSize);
});

frameSchema.index({ status: 1, frameSize: 1 });

export default mongoose.models.Frame || mongoose.model('Frame', frameSchema);
