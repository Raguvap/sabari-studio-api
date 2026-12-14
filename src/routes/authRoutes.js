import { Router } from 'express';
import { body } from 'express-validator';
import { login, logout, me } from '../controllers/authController.js';
import { protectAdmin } from '../middleware/auth.js';
import validate from '../middleware/validate.js';
import asyncHandler from '../utils/asyncHandler.js';

const router = Router();
router.post('/login',
  body('email').isEmail().normalizeEmail().withMessage('Enter a valid email address.'),
  body('password').isString().isLength({ min: 1, max: 128 }),
  validate, asyncHandler(login));
router.post('/logout', logout);
router.get('/me', protectAdmin, me);
export default router;
