import { validationResult } from 'express-validator';
import HttpError from '../utils/HttpError.js';

export default function validate(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return next(new HttpError(400, errors.array().map((error) => error.msg).join('. ')));
  next();
}
