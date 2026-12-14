import { Router } from 'express';
import { query } from 'express-validator';
import { getDashboardSummary, getMonthlyRevenue, getPaymentModes } from '../controllers/paymentController.js';
import { PAYMENT_MODES } from '../models/Payment.js';
import { protectAdmin } from '../middleware/auth.js';
import validate from '../middleware/validate.js';
import asyncHandler from '../utils/asyncHandler.js';

const router = Router();
router.use(protectAdmin);
const filters = [
  query('month').optional().isInt({ min: 1, max: 12 }).toInt(),
  query('year').optional().isInt({ min: 2000, max: 2200 }).toInt(),
  query('from').optional().matches(/^\d{4}-\d{2}-\d{2}$/),
  query('to').optional().matches(/^\d{4}-\d{2}-\d{2}$/),
  query('paymentMode').optional().isIn(PAYMENT_MODES),
  query('customerName').optional().isString().trim().isLength({ max: 120 }),
  query('search').optional().isString().trim().isLength({ max: 120 }),
];
router.get('/summary', filters, validate, asyncHandler(getDashboardSummary));
router.get('/payment-modes', filters, validate, asyncHandler(getPaymentModes));
router.get('/monthly-revenue', query('year').isInt({ min: 2000, max: 2200 }).toInt(), validate, asyncHandler(getMonthlyRevenue));
export default router;
