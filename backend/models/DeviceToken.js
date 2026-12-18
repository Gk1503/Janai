import mongoose from 'mongoose';

// A phone running the staff app, registered for push notifications (Firebase Cloud Messaging). A token
// belongs to whichever account last signed in on that phone, so a shared phone never notifies the
// previous user; tokens Firebase reports as no longer valid are deleted when a send fails.
const deviceTokenSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  token: { type: String, required: true, unique: true, trim: true, maxlength: 4096 },
  platform: { type: String, enum: ['android', 'ios'], default: 'android' },
}, { timestamps: true });

export default mongoose.model('DeviceToken', deviceTokenSchema);
