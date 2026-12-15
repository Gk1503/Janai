import mongoose from 'mongoose';

// One pending password-reset code per email address. Only a keyed hash of the code is stored, and the
// document removes itself once it has expired.
const passwordResetSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  codeHash: { type: String, required: true },
  attempts: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
}, { timestamps: true });

export default mongoose.model('PasswordReset', passwordResetSchema);
