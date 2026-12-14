import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import connectDB from './config/db.js';
import authRoutes from './routes/authRoutes.js';
import customerRoutes from './routes/customerRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';
import frameRoutes from './routes/frameRoutes.js';
import paymentRoutes from './routes/paymentRoutes.js';
import errorHandler from './middleware/errorHandler.js';
import asyncHandler from './utils/asyncHandler.js';
import HttpError from './utils/HttpError.js';

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(helmet());

const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:5173')
  .split(',').map((origin) => origin.trim()).filter(Boolean);
if (process.env.NODE_ENV !== 'production' && !process.env.VERCEL) {
  allowedOrigins.push('http://localhost:5173', 'http://127.0.0.1:5173');
}
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new HttpError(403, 'This website is not allowed to access the API.'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Idempotency-Key'],
}));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many sign-in attempts. Try again in 15 minutes.' },
});
const requireDatabase = asyncHandler(async (req, res, next) => {
  await connectDB();
  next();
});

app.get('/', (req, res) => res.json({ message: 'Sabari Studio API is running.', status: 'ok' }));
app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.get('/api/health/db', asyncHandler(async (req, res) => {
  const connection = await connectDB();
  await connection.db.admin().ping();
  res.json({ status: 'ok', database: 'connected' });
}));

app.use('/api/auth/login', loginLimiter);
app.use('/api/auth', requireDatabase, authRoutes);
app.use('/api/payments', requireDatabase, paymentRoutes);
app.use('/api/frames', requireDatabase, frameRoutes);
app.use('/api/dashboard', requireDatabase, dashboardRoutes);
app.use('/api/customers', requireDatabase, customerRoutes);
app.use('/api', (req, res, next) => next(new HttpError(404, 'API endpoint not found.')));
app.use(errorHandler);

export default app;
