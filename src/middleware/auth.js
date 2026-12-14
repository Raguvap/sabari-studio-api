import jwt from 'jsonwebtoken';
import Admin from '../models/Admin.js';
import HttpError from '../utils/HttpError.js';
import asyncHandler from '../utils/asyncHandler.js';

export const adminCookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
  path: '/',
  maxAge: 8 * 60 * 60 * 1000,
});

export const protectAdmin = asyncHandler(async (req, res, next) => {
  const token = req.cookies?.sabari_admin;
  if (!token) throw new HttpError(401, 'Please sign in to continue.');
  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    throw new HttpError(401, 'Your session has expired. Please sign in again.');
  }
  if (payload.role !== 'admin' || !payload.sub) throw new HttpError(403, 'Administrator access is required.');
  const admin = await Admin.findOne({ _id: payload.sub, isActive: true }).select('name email');
  if (!admin) throw new HttpError(401, 'Your administrator account is unavailable.');
  req.admin = admin;
  next();
});
