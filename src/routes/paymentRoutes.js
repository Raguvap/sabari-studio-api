import { Router } from 'express';
import { body, header, param, query } from 'express-validator';
import { collectPayment, confirmDelivery, createPayment, deletePayment, getPayment, getPaymentReport, listPayments, undoDelivery, updatePayment } from '../controllers/paymentController.js';
import { PAYMENT_MODES } from '../models/Payment.js';
import { protectAdmin } from '../middleware/auth.js';
import validate from '../middleware/validate.js';
import asyncHandler from '../utils/asyncHandler.js';
import { istDateStart } from '../utils/istDates.js';

const router = Router();
router.use(protectAdmin);

const paymentValidation = [
  body('customerName').isString().trim().isLength({ min: 2, max: 120 }).withMessage('Customer name must be between 2 and 120 characters.'),
  body('villageName').optional({ values: 'falsy' }).isString().trim().isLength({ max: 120 })
    .withMessage('Village name cannot exceed 120 characters.'),
  body('contactNumber').optional({ values: 'falsy' }).isString().trim().matches(/^[6-9]\d{9}$/)
    .withMessage('Enter a valid 10-digit Indian mobile number.'),
  body('frameId').optional({ values: 'falsy' }).isMongoId().withMessage('Choose a valid frame size.'),
  body('frames').optional().isArray({ min: 1 }).withMessage('Select at least one frame size.').bail()
    .custom((frames, { req }) => {
      if (req.body.frameId) return false;
      const frameIds = frames.map((frame) => frame?.frameId?.toString().toLowerCase());
      return frameIds.every(Boolean) && new Set(frameIds).size === frameIds.length;
    }).withMessage('Choose each frame size only once.'),
  body('frames.*.frameId').if((value, { req }) => Array.isArray(req.body.frames))
    .isMongoId().withMessage('Choose a valid frame size.'),
  body('frames.*.quantity').if((value, { req }) => Array.isArray(req.body.frames))
    .isInt({ min: 1 }).withMessage('Frame count must be a positive whole number.').toInt(),
  body('frames.*.frameAmount').if((value, { req }) => Array.isArray(req.body.frames) && value !== undefined)
    .isFloat({ gt: 0, max: 999999999, decimal_digits: '0,2' })
    .withMessage('Frame amount must be greater than zero and have at most two decimal places.').toFloat(),
  body('amount').if((value, { req }) => !req.body.frameId && !Array.isArray(req.body.frames))
    .isFloat({ gt: 0, max: 999999999, decimal_digits: '0,2' }).withMessage('Amount must be greater than zero and have at most two decimal places.').toFloat(),
  body('frameAmount').if((value, { req }) => Boolean(req.body.frameId) && value !== undefined)
    .isFloat({ gt: 0, max: 999999999, decimal_digits: '0,2' })
    .withMessage('Frame amount must be greater than zero and have at most two decimal places.').toFloat(),
  body('amountReceived').if((value, { req }) => Boolean(req.body.frameId) || Array.isArray(req.body.frames))
    .isFloat({ min: 0, max: 999999999, decimal_digits: '0,2' }).withMessage('Amount received must be zero or more and have at most two decimal places.').toFloat(),
  body('paymentMode').isIn(PAYMENT_MODES).withMessage('Choose a valid payment mode.'),
  body('paymentDate').isString().custom((value) => { istDateStart(value); return true; }),
  body('notes').optional({ values: 'falsy' }).isString().trim().isLength({ max: 1000 }),
];

router.get('/',
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
  query('month').optional().isInt({ min: 1, max: 12 }).toInt(),
  query('year').optional().isInt({ min: 2000, max: 2200 }).toInt(),
  query('from').optional().matches(/^\d{4}-\d{2}-\d{2}$/),
  query('to').optional().matches(/^\d{4}-\d{2}-\d{2}$/),
  query('paymentMode').optional().isIn(PAYMENT_MODES),
  query('paymentStatus').optional().isIn(['Paid', 'Pending']),
  query('sort').optional().isIn(['date_asc', 'date_desc', 'amount_asc', 'amount_desc']),
  query('customerName').optional().isString().trim().isLength({ max: 120 }),
  query('search').optional().isString().trim().isLength({ max: 120 }),
  validate, asyncHandler(listPayments));
router.get('/reports',
  query('fromDate').optional({ values: 'falsy' }).matches(/^\d{4}-\d{2}-\d{2}$/),
  query('toDate').optional({ values: 'falsy' }).matches(/^\d{4}-\d{2}-\d{2}$/),
  query('customerName').optional({ values: 'falsy' }).isString().trim().isLength({ max: 120 }),
  query('paymentStatus').optional({ values: 'falsy' }).isIn(['Paid', 'Pending']),
  query('deliveryStatus').optional({ values: 'falsy' }).isIn(['On Progress', 'Delivered']),
  validate, asyncHandler(getPaymentReport));
router.post('/', header('Idempotency-Key').matches(/^[A-Za-z0-9._:-]{8,128}$/), paymentValidation, validate, asyncHandler(createPayment));
router.patch('/:id/collect',
  param('id').isMongoId(),
  body('balanceAmountReceived').isFloat({ gt: 0, max: 999999999, decimal_digits: '0,2' })
    .withMessage('Balance amount received must be greater than zero and have at most two decimal places.').toFloat(),
  validate, asyncHandler(collectPayment));
router.patch('/:id/deliver',
  param('id').isMongoId(),
  body('deliveryDate').isString().custom((value) => { istDateStart(value); return true; })
    .withMessage('Enter a valid delivery date.'),
  validate, asyncHandler(confirmDelivery));
router.patch('/:id/undo-delivery',
  param('id').isMongoId(),
  validate, asyncHandler(undoDelivery));
router.get('/:id', param('id').isMongoId(), validate, asyncHandler(getPayment));
router.put('/:id', param('id').isMongoId(), paymentValidation, validate, asyncHandler(updatePayment));
router.delete('/:id', param('id').isMongoId(), validate, asyncHandler(deletePayment));
export default router;
