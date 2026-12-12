// The SMS gateway (formerly the separate "SMS Gateway/backend" service), served by the store backend.
//   Dashboard     /sms-gateway
//   Website API   /v1/*
//   Phone app     /device/*   (the phone's "server URL" is this backend's address)
import express from 'express';
import { fileURLToPath } from 'node:url';
import { dashboard, publicApi, device } from './routes.js';
import { ApiError, requeueStale } from './messages.js';

const dashboardPage = fileURLToPath(new URL('./public/index.html', import.meta.url));

function gatewayError(err, _req, res, _next) {
  if (err instanceof ApiError) return res.status(err.status).json({ error: err.message });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'invalid JSON' });
  console.error('SMS gateway error:', err.name || 'Error');
  res.status(500).json({ error: 'internal error' });
}

/** Mount before the store's CORS and body parser: the gateway keeps its own limits and sends no CORS headers. */
export function mountSmsGateway(app) {
  const json = express.json({ limit: '100kb' });
  const unknown = (_req, res) => res.status(404).json({ error: 'not found' });
  app.get('/health', (_req, res) => res.json({ ok: true }));
  app.get('/sms-gateway', (_req, res) => res.sendFile(dashboardPage));
  app.use('/sms-gateway/api', json, dashboard, unknown, gatewayError);
  app.use('/v1', json, publicApi, unknown, gatewayError);
  app.use('/device', json, device, unknown, gatewayError);
}

export function startSmsGatewayJobs() {
  setInterval(() => requeueStale().catch(() => console.error('SMS gateway: could not requeue messages')), 60_000).unref();
}
