import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import Admin from '../models/Admin.js';
import HttpError from '../utils/HttpError.js';
import { adminCookieOptions } from '../middleware/auth.js';

function publicAdmin(admin) {
  return { id: admin.id, name: admin.name, email: admin.email };
}

export async function login(req, res) {
  const email = req.body.email.trim().toLowerCase();
  const admin = await Admin.findOne({ email, isActive: true }).select('+passwordHash');
  if (!admin || !(await bcrypt.compare(req.body.password, admin.passwordHash))) {
    throw new HttpError(401, 'Email or password is incorrect.');
  }
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET must be configured with at least 32 characters.');
  }
  const token = jwt.sign({ sub: admin.id, role: 'admin' }, process.env.JWT_SECRET, { expiresIn: '8h', algorithm: 'HS256' });
  res.cookie('sabari_admin', token, adminCookieOptions());
  res.json({ admin: publicAdmin(admin) });
}

export function logout(req, res) {
  const options = adminCookieOptions();
  delete options.maxAge;
  res.clearCookie('sabari_admin', options);
  res.json({ message: 'Signed out.' });
}

export function me(req, res) {
  res.json({ admin: publicAdmin(req.admin) });
}
