// Usage (from backend/): node scripts/createDeliveryStaff.js <loginId> <password> <mobile> ["Full Name"]
// Creates a delivery staff account that signs in at /delivery/login with its login ID and password.
// Safe to repeat: an existing account with that login ID gets the new password and is re-activated.
// Uses MONGODB_URI from backend/.env. Never prints the connection string.
import '../config/dns.js';
import 'dotenv/config';
import mongoose from 'mongoose';
import User from '../models/User.js';
import { ROLE_PRESETS } from '../config/permissions.js';
import { normalizeLoginId, normalizeOptionalMobile, splitFullName, validateTemporaryPassword } from '../utils/staffValidation.js';

const [loginId, password, mobile, fullName = 'Delivery Partner'] = process.argv.slice(2);
try {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is not set.');
  const login = normalizeLoginId(loginId);
  const pass = validateTemporaryPassword(password, login.value);
  const phone = normalizeOptionalMobile(mobile);
  const name = splitFullName(fullName);
  const problem = login.error || pass.error || phone.error || name.error || (!phone.value && 'A mobile number is required.');
  if (problem) throw new Error(problem);

  await mongoose.connect(process.env.MONGODB_URI);
  const permissions = ROLE_PRESETS.delivery_staff.permissions;
  let user = await User.findOne({ adminId: login.value }).select('+password');
  if (user && user.role !== 'staff') throw new Error(`"${login.value}" belongs to a non-staff account. Choose another login ID.`);
  if (!user) user = new User({ adminId: login.value, role: 'staff', firstName: name.value.firstName, lastName: name.value.lastName, phone: phone.value });
  Object.assign(user, { password: pass.value, staffRole: 'delivery_staff', permissions, isActive: true, mustChangePassword: false });
  await user.save();
  console.log(`Delivery staff ready. Login ID: ${login.value}`);
} catch (error) {
  console.error(`Could not create the account: ${error.message}`);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
