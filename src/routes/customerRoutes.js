import { Router } from 'express';
import { query } from 'express-validator';
import { listCustomers } from '../controllers/paymentController.js';
import { protectAdmin } from '../middleware/auth.js';
import validate from '../middleware/validate.js';
import asyncHandler from '../utils/asyncHandler.js';

const router = Router();
router.get('/', protectAdmin, query('search').optional().isString().trim().isLength({ max: 120 }), validate, asyncHandler(listCustomers));
export default router;
