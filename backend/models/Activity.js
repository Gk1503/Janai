import mongoose from 'mongoose';

// The live activity feed shown in the staff app and the admin panel's bell. Each entry records who may
// see it: the owner always; staff holding any permission in `audience`; and the accounts in
// `recipients` (for example the rider a delivery was assigned to). Entries are short summaries that
// never carry a phone number, email or street address: the REST endpoints stay the source of every
// detail, with their own permission and masking rules.
const refSchema = new mongoose.Schema({
  kind: { type: String, trim: true },
  id: { type: mongoose.Schema.Types.ObjectId },
}, { _id: false });

const activitySchema = new mongoose.Schema({
  type: { type: String, required: true, trim: true, maxlength: 60 },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  message: { type: String, trim: true, maxlength: 300, default: '' },
  audience: { type: [String], default: [] },
  recipients: { type: [mongoose.Schema.Types.ObjectId], default: [] },
  ref: { type: refSchema, default: undefined },
  path: { type: String, trim: true, maxlength: 200, default: '' },
}, { timestamps: { createdAt: true, updatedAt: false } });

// The feed is a recent-activity view, not an audit log (orders keep their own statusHistory), so old
// entries expire on their own after 90 days.
activitySchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 90 });
activitySchema.index({ audience: 1, _id: -1 });
activitySchema.index({ recipients: 1, _id: -1 });

export default mongoose.model('Activity', activitySchema);
