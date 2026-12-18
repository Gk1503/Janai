import { Router } from 'express';
import { listActivity } from '../controllers/activityController.js';
import { requireAuth, requirePanelAccess } from '../middleware/auth.js';

// The live feed's history, for the owner and staff. Each entry is filtered by the viewer's current
// permissions in the controller.
const router = Router();
router.get('/', requireAuth, requirePanelAccess, listActivity);
export default router;
