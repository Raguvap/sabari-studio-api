import HttpError from '../utils/HttpError.js';

function redactMongoUri(value = '') {
  return value.replace(/mongodb(?:\+srv)?:\/\/[^\s"'<>]+/gi, (uri) => {
    const schemeEnd = uri.indexOf('//') + 2;
    const at = uri.indexOf('@', schemeEnd);
    return at === -1 ? `${uri.slice(0, schemeEnd)}[REDACTED]` : `${uri.slice(0, schemeEnd)}[REDACTED]${uri.slice(at)}`;
  });
}

function isDatabaseError(error) {
  return ['MongooseServerSelectionError', 'MongoServerSelectionError', 'MongoNetworkError', 'MongoNetworkTimeoutError', 'MongoTimeoutError']
    .includes(error.name) || /MONGODB_URI is not configured|server selection timed out|connection timed out|ECONNREFUSED|ENOTFOUND/i.test(error.message || '');
}

export default function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error.name === 'ValidationError') {
    return res.status(400).json({ message: Object.values(error.errors).map(({ message }) => message).join('. ') });
  }
  if (error.name === 'CastError') return res.status(400).json({ message: 'The requested record ID is invalid.' });
  if (error.code === 11000) return res.status(409).json({ message: 'A record with that value already exists.' });
  const databaseUnavailable = isDatabaseError(error) || req.path === '/api/health/db';
  const status = databaseUnavailable ? 503 : (Number.isInteger(error.status) ? error.status : 500);
  const message = databaseUnavailable
    ? 'The database is temporarily unavailable.'
    : (status >= 500 ? 'An unexpected server error occurred.' : error.message);
  if (status >= 500) console.error('API request failed:', { method: req.method, path: req.path, status, name: error.name, message: redactMongoUri(error.message), stack: redactMongoUri(error.stack) });
  else console.warn('API request rejected:', { method: req.method, path: req.path, status, message });
  if (req.path === '/api/health/db' && databaseUnavailable) {
    return res.status(status).json({ status: 'error', database: 'unavailable', message });
  }
  return res.status(status).json({ message });
}
