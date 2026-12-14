import 'dotenv/config';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import Admin from '../models/Admin.js';

try {
  await connectDB();
  const { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME = 'Sabari Studio Admin' } = process.env;
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12) {
    throw new Error('Set ADMIN_EMAIL and an ADMIN_PASSWORD of at least 12 characters in the backend environment.');
  }
  const email = ADMIN_EMAIL.trim().toLowerCase();
  if (await Admin.exists({ email })) throw new Error('An administrator with ADMIN_EMAIL already exists. No account was changed.');
  await Admin.create({
    name: ADMIN_NAME.trim(),
    email,
    passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 12),
  });
  console.log('Administrator created.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
