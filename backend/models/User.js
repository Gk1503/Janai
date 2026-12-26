import mongoose from 'mongoose';
import bcrypt from 'bcrypt';

const locationSchema = new mongoose.Schema({ lat: Number, lng: Number, accuracy: Number }, { _id: false });

const addressSchema = new mongoose.Schema({
  label: { type: String, trim: true, default: 'Home' },
  recipient: { type: String, trim: true },
  phone: { type: String, trim: true },
  house: { type: String, trim: true, default: '' },
  street: { type: String, required: true, trim: true },
  landmark: { type: String, trim: true, default: '' },
  city: { type: String, trim: true, default: '' },
  state: { type: String, trim: true, default: '' },
  postalCode: { type: String, required: true, trim: true },
  location: { type: locationSchema, default: undefined },
  isDefault: { type: Boolean, default: false },
});

function isNotStaff() {
  return this.role !== 'staff';
}

// Only the owner account (the single 'admin') is required to have an email. Staff are managed by the
// owner and never need one; customers can now register with just a mobile number, matching the
// mobile-OTP-only sign-in flow — email stays an optional contact detail for them.
function isOwner() {
  return this.role === 'admin';
}

const userSchema = new mongoose.Schema({
  firstName: { type: String, required: true, trim: true, maxlength: 60 },
  // Staff accounts are managed by the owner and may have only a single name, no email and no mobile number.
  lastName: { type: String, required: isNotStaff, trim: true, maxlength: 60, default: '' },
  // Uniqueness comes from the partial index declared below, so accounts without an email never collide.
  email: { type: String, required: isOwner, lowercase: true, trim: true },
  phone: { type: String, required: isNotStaff, trim: true, index: true },
  adminId: { type: String, trim: true, lowercase: true, unique: true, sparse: true },
  password: { type: String, required: true, select: false },
  // 'admin' is the single owner account; 'staff' accounts are created by the owner.
  role: { type: String, enum: ['customer', 'admin', 'staff'], default: 'customer' },
  // Documents created before these fields existed read as active with no forced password change.
  isActive: { type: Boolean, default: true },
  // Only meaningful for role 'staff'; see config/permissions.js. Never written from customer-facing endpoints.
  permissions: { type: [String], default: [] },
  staffRole: { type: String, trim: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  mustChangePassword: { type: Boolean, default: false },
  lastLoginAt: { type: Date },
  // Set when an owner deletes a customer who still has orders: the personal details are wiped and the
  // stub is kept only so those order records keep pointing at a valid account. Hidden from customer lists.
  deletedAt: { type: Date },
  addresses: { type: [addressSchema], default: [] },
}, { timestamps: true });

// Email is unique only where one is present. A database created before this change may still hold the
// legacy non-partial `email_1` index; see config/userIndexes.js and `npm run migrate:user-indexes`.
userSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: 'string' } }, name: 'email_unique_when_present' });

userSchema.pre('save', async function hashPassword() {
  if (this.isModified('password')) this.password = await bcrypt.hash(this.password, 12);
});

userSchema.methods.toSafeJSON = function toSafeJSON() {
  const user = this.toObject();
  const fields = [
    '_id', 'firstName', 'lastName', 'email', 'phone', 'role', 'isActive',
    'mustChangePassword', 'createdAt',
  ];
  if (user.role === 'customer' || user.addresses?.length) fields.push('addresses');
  if (user.role === 'staff' || user.role === 'admin') fields.push('adminId', 'permissions', 'staffRole', 'lastLoginAt');
  return Object.fromEntries(fields.filter((key) => user[key] !== undefined).map((key) => [key, user[key]]));
};

export default mongoose.model('User', userSchema);
