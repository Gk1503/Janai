import mongoose from 'mongoose';

// The pre-order basket a customer has chosen but not placed yet, kept with their account so it follows
// them to another device. Only product ids and quantities are stored; prices are read when it is shown.
const itemSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  quantity: { type: Number, required: true, min: 0.001 },
}, { _id: false });

const draftSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  items: { type: [itemSchema], default: [] },
}, { timestamps: true });

export default mongoose.model('PreOrderDraft', draftSchema);
