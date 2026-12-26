import './config/dns.js';
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import compression from 'compression';
import { connectDB } from './config/db.js';
import authRoutes from './routes/authRoutes.js';
import productRoutes from './routes/productRoutes.js';
import categoryRoutes from './routes/categoryRoutes.js';
import cartRoutes from './routes/cartRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import preOrderRoutes from './routes/preOrderRoutes.js';
import bulkOrderRoutes from './routes/bulkOrderRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import deliveryRoutes from './routes/deliveryRoutes.js';
import contactRoutes from './routes/contactRoutes.js';
import settingsRoutes from './routes/settingsRoutes.js';
import promotionRoutes from './routes/promotionRoutes.js';
import vendorRoutes from './routes/vendorRoutes.js';
import inventoryRoutes from './routes/inventoryRoutes.js';
import stockRoutes from './routes/stockRoutes.js';
import geoRoutes from './routes/geoRoutes.js';
import activityRoutes from './routes/activityRoutes.js';
import deviceRoutes from './routes/deviceRoutes.js';
import { attachRealtime } from './realtime/socketServer.js';
import { ensureDefaultAdmin } from './config/defaultAdmin.js';
import { assertOwnerNotUsingDefaultPassword, assertSecureConfig } from './config/startupChecks.js';
import { legacyEmailIndexPresent } from './config/userIndexes.js';
import { legacyMobileIndexPresent } from './config/loginOtpIndexes.js';
import { ensureDefaultCategories } from './config/defaultCategories.js';
import { mountSmsGateway, startSmsGatewayJobs } from './smsGateway/index.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';

const app = express();
// Behind a reverse proxy (nginx on the VPS) every request arrives from the proxy's address, which would
// make the per-IP login throttling (utils/loginRateLimit.js) lock out everyone at once. TRUST_PROXY tells
// Express which proxy to believe for the real client address, e.g. TRUST_PROXY=loopback.
if (process.env.TRUST_PROXY) app.set('trust proxy', /^\d+$/.test(process.env.TRUST_PROXY) ? Number(process.env.TRUST_PROXY) : process.env.TRUST_PROXY);
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
mountSmsGateway(app);
app.use(cors());
// Compresses replies: order and report lists shrink to a small fraction on mobile data.
app.use(compression());
// Default body limit (100kb) is too small for products with several base64-encoded
// images; 15mb comfortably covers up to 8 compressed images.
app.use(express.json({ limit: '15mb' }));

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/preorders', preOrderRoutes);
app.use('/api/bulk-orders', bulkOrderRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/delivery', deliveryRoutes);
app.use('/api/contact', contactRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/promotions', promotionRoutes);
app.use('/api/vendors', vendorRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/stock', stockRoutes);
app.use('/api/geo', geoRoutes);
app.use('/api/activity', activityRoutes);
app.use('/api/devices', deviceRoutes);
app.use(notFound);
app.use(errorHandler);

const port = process.env.PORT || 5002;

try {
  assertSecureConfig();
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

// Read-only notice; the index is replaced only by the explicit `npm run migrate:user-indexes`.
async function warnAboutLegacyEmailIndex() {
  if (await legacyEmailIndexPresent()) console.warn('Notice: the legacy unique email index is still present, so only one staff account without an email can exist. Run "npm run migrate:user-indexes" once to allow several.');
}

// Read-only notice; the index is replaced only by the explicit `npm run migrate:login-otp-indexes`.
async function warnAboutLegacyMobileIndex() {
  if (await legacyMobileIndexPresent()) console.warn('Notice: the legacy unique index on LoginOtp.mobile is still present, so a customer login OTP and a delivery login OTP cannot both be pending for the same mobile number. Run "npm run migrate:login-otp-indexes" once to replace it with the compound (mobile, purpose) index.');
}

connectDB()
  .then(ensureDefaultAdmin)
  .then(assertOwnerNotUsingDefaultPassword)
  .then(warnAboutLegacyEmailIndex)
  .then(warnAboutLegacyMobileIndex)
  .then(ensureDefaultCategories)
  .then(() => {
    const server = app.listen(port, () => console.log(`Server running on port ${port}`));
    // Live updates share the API's port (and its HTTPS proxy), at /socket.io.
    attachRealtime(server);
  })
  .then(startSmsGatewayJobs)
  .catch((error) => {
    if (error.message?.startsWith('Insecure production configuration')) {
      console.error(error.message);
      process.exit(1);
    }
    const code = error.code || error.cause?.code;
    console.error('Startup failed: database connection could not be established.', code ? `[${code}]` : '');
    process.exit(1);
  });
