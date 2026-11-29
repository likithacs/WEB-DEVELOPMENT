import mongoose from 'mongoose'

const projectRequestSchema = new mongoose.Schema({
  requestId: { type: String, required: true, unique: true, index: true },
  personal: {
    fullName: { type: String, required: true, trim: true }, mobile: { type: String, required: true }, email: { type: String, required: true, lowercase: true },
    category: { type: String, enum: ['Student', 'Professional'], required: true }, designation: { type: String, required: true },
    collegeName: String, companyName: String, city: { type: String, required: true }, state: { type: String, required: true },
    country: { type: String, required: true }, locationText: String,
  },
  requirements: {
    websiteType: String, websiteName: String, description: { type: String, required: true }, requiredPages: [String],
    references: String, additional: String,
  },
  timeline: String, customDeadline: String, projectPrice: { type: Number, required: true, min: 0 },
  discountApplied: { type: Boolean, default: false },
  discountPercent: { type: Number, default: 0 },
  finalPrice: { type: Number, default: 0 },
  advance: Number, remaining: Number, advanceAcknowledged: Boolean,
  referenceFiles: [{ originalName: String, storedName: String, mimeType: String, size: Number }],
  paymentReceipt: { originalName: String, storedName: String, mimeType: String, size: Number },
  transactionId: { type: String, trim: true, default: '' },
  paymentStatus: { type: String, enum: ['Pending', 'Submitted', 'Verified', 'Rejected'], default: 'Pending' },
  paymentVerifiedAt: Date,
  emailStatus: { type: String, enum: ['queued', 'sent', 'failed'], default: 'queued' },
  status: { type: String, enum: ['New', 'Reviewing', 'Confirmed', 'In Progress', 'Delivered', 'Cancelled'], default: 'New' },
}, { timestamps: true })

export default mongoose.model('ProjectRequest', projectRequestSchema)
