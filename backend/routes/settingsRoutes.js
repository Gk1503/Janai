import { Router } from 'express';
import {
  getDeliveryArea, updateDeliveryArea,
  getGeneralSettings, getNotificationSettings, getOrderSettings, getPricingSettings,
  updateGeneralSettings, updateNotificationSettings, updateOrderSettings, updatePricingSettings,
} from '../controllers/settingsController.js';
import { requireAuth, requireOwner } from '../middleware/auth.js';

const router = Router();
// Public read: business name/logo/contact/address/hours are storefront information, not a secret.
router.get('/general', getGeneralSettings);
// Only an active owner/admin account may write business settings.
router.patch('/general', requireAuth, requireOwner, updateGeneralSettings);

// Public read: cart/checkout need the current delivery fee and minimum-order rule before sign-in too.
router.get('/orders-delivery', getOrderSettings);
router.patch('/orders-delivery', requireAuth, requireOwner, updateOrderSettings);

// Public read: the storefront checks a customer's pincode before sign-in too.
router.get('/delivery-area', getDeliveryArea);
router.patch('/delivery-area', requireAuth, requireOwner, updateDeliveryArea);

// Owner-only on BOTH read and write: unlike branding and delivery pricing, the customer-SMS switches
// have no public consumer, so this category is never readable without an owner session.
router.get('/notifications', requireAuth, requireOwner, getNotificationSettings);
router.patch('/notifications', requireAuth, requireOwner, updateNotificationSettings);

// Owner-only on BOTH read and write — universal pricing rules are internal markup strategy, never
// exposed to staff, customers, or the public storefront.
router.get('/pricing-rules', requireAuth, requireOwner, getPricingSettings);
router.patch('/pricing-rules', requireAuth, requireOwner, updatePricingSettings);

export default router;
