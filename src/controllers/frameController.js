import Frame from '../models/Frame.js';
import HttpError from '../utils/HttpError.js';
import { compareFrameSizes } from '../utils/frameSize.js';

function duplicateSizeError(error) {
  if (error.code === 11000 && error.keyPattern?.normalizedSize) {
    throw new HttpError(409, 'A frame with this size already exists.');
  }
  throw error;
}

function buildFrameFilter(query) {
  const filter = {};
  if (query.status) filter.status = query.status;
  if (query.search) {
    const escapedSearch = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.frameSize = { $regex: escapedSearch, $options: 'i' };
  }
  return filter;
}

export async function listFrames(req, res) {
  const filter = buildFrameFilter(req.query);
  const frames = await Frame.find(filter).lean();
  frames.sort((first, second) => compareFrameSizes(first.frameSize, second.frameSize));
  res.json({ frames, total: frames.length });
}

export async function listActiveFrames(req, res) {
  const frames = await Frame.find({ status: 'Active' }).lean();
  frames.sort((first, second) => compareFrameSizes(first.frameSize, second.frameSize));
  res.json({ frames, total: frames.length });
}

export async function createFrame(req, res) {
  try {
    const frame = await Frame.create({
      frameSize: req.body.frameSize,
      frameAmount: req.body.frameAmount,
      status: req.body.status,
    });
    return res.status(201).json({ frame });
  } catch (error) {
    return duplicateSizeError(error);
  }
}

export async function updateFrame(req, res) {
  const frame = await Frame.findById(req.params.id);
  if (!frame) throw new HttpError(404, 'Frame details not found.');
  frame.frameSize = req.body.frameSize;
  frame.frameAmount = req.body.frameAmount;
  frame.status = req.body.status;
  try {
    await frame.save();
  } catch (error) {
    return duplicateSizeError(error);
  }
  res.json({ frame });
}

export async function deleteFrame(req, res) {
  const frame = await Frame.findByIdAndDelete(req.params.id);
  if (!frame) throw new HttpError(404, 'Frame details not found.');
  res.json({ message: 'Frame details deleted.' });
}
