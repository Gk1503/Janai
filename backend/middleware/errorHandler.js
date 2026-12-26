import { STATUS_CODES } from 'node:http';

export function notFound(req, res) {
  return res.status(404).json({ message: 'Not found.' });
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  let status = error.statusCode ?? error.status ?? res.statusCode;
  if (error.name === 'ValidationError' || error.name === 'CastError') status = 400;
  if (error.code === 11000) status = 409;
  if (!Number.isInteger(status) || status < 400 || status > 599) status = 500;

  let message = STATUS_CODES[status] || 'Request failed.';
  if (error.code === 11000) message = 'A record with that value already exists.';
  if (status >= 500) {
    console.error('API error:', status);
    message = 'Unexpected server error.';
  }
  return res.status(status).json({ message });
}
