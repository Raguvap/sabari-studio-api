import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { createFrame, deleteFrame, listActiveFrames, listFrames, updateFrame } from '../controllers/frameController.js';
import { FRAME_STATUSES } from '../models/Frame.js';
import { protectAdmin } from '../middleware/auth.js';
import validate from '../middleware/validate.js';
import asyncHandler from '../utils/asyncHandler.js';

const router = Router();
router.use(protectAdmin);

const frameValidation = [
  body('frameSize').isString().trim().isLength({ min: 1, max: 60 }).withMessage('Frame size must be between 1 and 60 characters.'),
  body('frameAmount').isFloat({ gt: 0, max: 999999999, decimal_digits: '0,2' }).toFloat().withMessage('Frame amount must be greater than zero and have at most two decimal places.'),
  body('status').isIn(FRAME_STATUSES).withMessage('Choose Active or Inactive status.'),
];

router.get('/active', asyncHandler(listActiveFrames));
router.get('/',
  query('status').optional().isIn(FRAME_STATUSES),
  query('search').optional().isString().trim().isLength({ max: 60 }),
  validate, asyncHandler(listFrames));
router.post('/', frameValidation, validate, asyncHandler(createFrame));
router.put('/:id', param('id').isMongoId(), frameValidation, validate, asyncHandler(updateFrame));
router.delete('/:id', param('id').isMongoId(), validate, asyncHandler(deleteFrame));

export default router;
