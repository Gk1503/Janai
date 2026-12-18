import { Router } from 'express';
import { registerDevice, unregisterDevice } from '../controllers/deviceController.js';
import { requireAuthAllowingPasswordChange, requirePanelAccess } from '../middleware/auth.js';

// Push-notification registration for the staff app (owner and staff only; customers use the website).
// requireAuthAllowingPasswordChange, like the rider endpoints: a rider with a temporary password still
// gets alerts for deliveries assigned to them.
const router = Router();
router.use(requireAuthAllowingPasswordChange, requirePanelAccess);
router.post('/', registerDevice);
router.delete('/', unregisterDevice);
export default router;
