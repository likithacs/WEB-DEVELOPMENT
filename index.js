import 'dotenv/config'
import express from 'express'
import mongoose from 'mongoose'
import multer from 'multer'
import cors from 'cors'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import nodemailer from 'nodemailer'
import path from 'node:path'
import fs from 'node:fs'
import crypto from 'node:crypto'
import ProjectRequest from './models/ProjectRequest.js'

const app = express()
const port = Number(process.env.PORT || 5000)
app.use(helmet({ crossOriginResourcePolicy: false }))
app.use(cors({ origin: process.env.CLIENT_URL ? process.env.CLIENT_URL.split(',') : true }))
app.use(express.json({ limit: '1mb' }))

const uploadDir = path.resolve('server/uploads')
fs.mkdirSync(uploadDir, { recursive: true })
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${path.extname(file.originalname).toLowerCase()}`),
})
const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
const upload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024, files: 6 }, fileFilter: (_req, file, cb) => allowedTypes.has(file.mimetype) ? cb(null, true) : cb(new Error('Unsupported file type')) })
const fileInfo = (file) => file ? { originalName: file.originalname, storedName: file.filename, mimeType: file.mimetype, size: file.size } : null

const submissionLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false, message: { message: 'Too many requests. Please try again later.' } })

async function connectDatabase() {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is not configured')
  await mongoose.connect(process.env.MONGODB_URI)
  console.log('MongoDB connected')
}

function createTransporter() {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) return null
  return nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587), secure: process.env.SMTP_SECURE === 'true', auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } })
}

async function sendNotification(doc) {
  const transporter = createTransporter()
  if (!transporter) return false
  const recipient = process.env.BUSINESS_EMAIL
  if (!recipient) return false
  await transporter.sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to: recipient,
    replyTo: doc.personal.email,
    subject: `New project request ${doc.requestId} — ${doc.requirements.websiteType}`,
    text: `New project request\nRequest ID: ${doc.requestId}\nName: ${doc.personal.fullName}\nEmail: ${doc.personal.email}\nMobile: ${doc.personal.mobile}\nCategory: ${doc.personal.category}\nWebsite: ${doc.requirements.websiteType}\nTimeline: ${doc.timeline}\nPrice: INR ${doc.projectPrice}\nAdvance: INR ${doc.advance}\nDescription: ${doc.requirements.description}`,
  })
  return true
}

app.get('/api/health', (_req, res) => res.json({ status: 'ok' }))
app.use('/api/uploads', express.static(uploadDir, { fallthrough: false }))

const publicDir = path.resolve('public')
const qrUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, publicDir),
    filename: (_req, _file, cb) => cb(null, 'payment-qr.png'),
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype) ? cb(null, true) : cb(new Error('Upload a JPG, PNG or WebP QR image')),
})

function requireAdmin(req, res, next) {
  const adminSecret = process.env.ADMIN_SECRET
  if (!adminSecret) return res.status(503).json({ message: 'Admin access is not configured.' })
  if (req.get('x-admin-key') !== adminSecret) return res.status(401).json({ message: 'Invalid admin key.' })
  next()
}

app.post('/api/admin/payment-qr', requireAdmin, qrUpload.single('paymentQr'), (req, res) => {
  if (!req.file) return res.status(400).json({ message: 'Payment QR image is required.' })
  res.json({ message: 'Payment QR updated successfully.', url: '/payment-qr.png' })
})

app.get('/api/admin/requests', requireAdmin, async (_req, res) => {
  const requests = await ProjectRequest.find().sort({ createdAt: -1 }).lean()
  res.json({ requests })
})

app.patch('/api/admin/requests/:requestId', requireAdmin, async (req, res) => {
  const allowedStatus = ['New', 'Reviewing', 'Confirmed', 'In Progress', 'Delivered', 'Cancelled']
  const allowedPayment = ['Pending', 'Submitted', 'Verified', 'Rejected']
  const updates = {}
  if (allowedStatus.includes(req.body.status)) updates.status = req.body.status
  if (allowedPayment.includes(req.body.paymentStatus)) updates.paymentStatus = req.body.paymentStatus

  if (req.body.status === 'Confirmed') {
    const discountedCount = await ProjectRequest.countDocuments({ status: 'Confirmed', discountApplied: true })
    const request = await ProjectRequest.findOne({ requestId: req.params.requestId })
    if (discountedCount < 10 && Number(request?.projectPrice) <= 500) {
      updates.discountApplied = true
      updates.discountPercent = 40
      updates.projectPrice = 500
      updates.finalPrice = 300
    } else {
      updates.discountApplied = false
      updates.discountPercent = 0
      updates.finalPrice = Number(request?.projectPrice || 0)
    }
  }
  if (updates.finalPrice !== undefined) {
    updates.advance = Math.round(updates.finalPrice * 0.3)
    updates.remaining = updates.finalPrice - updates.advance
  }
  if (updates.paymentStatus === 'Verified') updates.paymentVerifiedAt = new Date()

  const doc = await ProjectRequest.findOneAndUpdate({ requestId: req.params.requestId }, updates, { new: true, runValidators: true })
  if (!doc) return res.status(404).json({ message: 'Order not found.' })
  res.json({ requestId: doc.requestId, status: doc.status, paymentStatus: doc.paymentStatus, projectPrice: doc.projectPrice, finalPrice: doc.finalPrice, advance: doc.advance, remaining: doc.remaining })
})

app.post('/api/requests/:requestId/payment', submissionLimiter, upload.single('paymentScreenshot'), async (req, res) => {
  const transactionId = String(req.body.transactionId || '').trim()
  if (!transactionId) return res.status(400).json({ message: 'Transaction ID is required.' })
  if (!req.file) return res.status(400).json({ message: 'Payment screenshot is required.' })
  const doc = await ProjectRequest.findOne({ requestId: req.params.requestId })
  if (!doc) return res.status(404).json({ message: 'Order not found.' })
  doc.transactionId = transactionId
  doc.paymentReceipt = fileInfo(req.file)
  doc.paymentStatus = 'Submitted'
  await doc.save()
  res.json({ requestId: doc.requestId, paymentStatus: doc.paymentStatus, message: 'Payment submitted for verification.' })
})

app.post('/api/requests', submissionLimiter, upload.fields([{ name: 'referenceFiles', maxCount: 5 }, { name: 'paymentReceipt', maxCount: 1 }]), async (req, res) => {
  try {
    const body = req.body
    const requiredPages = (() => { try { return JSON.parse(body.requiredPages || '[]') } catch { return [] } })()
    const mobile = String(body.mobile || '').replace(/\D/g, '')
    const email = String(body.email || '').trim()
    if (!body.fullName || !mobile || !/^\S+@\S+\.\S+$/.test(email) || !body.description || !body.city || !body.state || !body.country || !body.designation) {
      return res.status(400).json({ message: 'Please complete all required fields with valid information.' })
    }
    if (mobile.length < 10 || mobile.length > 15) return res.status(400).json({ message: 'Enter a valid mobile number.' })
    if (!body.advanceAcknowledged || body.advanceAcknowledged === 'false') return res.status(400).json({ message: 'Advance payment acknowledgement is required.' })

    const projectPrice = Math.max(500, Number(body.projectPrice || 500))
    const finalPrice = projectPrice
    const advance = Math.round(finalPrice * 0.3)

    const duplicate = await ProjectRequest.findOne({
      'personal.email': email.toLowerCase(),
      'personal.mobile': mobile,
      'requirements.description': String(body.description).trim(),
      createdAt: { $gte: new Date(Date.now() - 10 * 60 * 1000) },
    }).sort({ createdAt: -1 })
    if (duplicate) {
      return res.status(200).json({
        requestId: duplicate.requestId,
        websiteType: duplicate.requirements.websiteType,
        timeline: duplicate.timeline === 'Custom Deadline' ? duplicate.customDeadline : duplicate.timeline,
        projectPrice: duplicate.projectPrice,
        advance: duplicate.advance,
        message: 'An identical recent request was found; it was not submitted again.',
      })
    }

    const requestId = `WC-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`

    const doc = await ProjectRequest.create({
      requestId,
      personal: { fullName: body.fullName.trim(), mobile, email: email.toLower(), category: body.category, designation: body.designation,
        collegeName: body.collegeName, companyName: body.companyName, city: body.city, state: body.state, country: body.country, locationText: body.locationText },
      requirements: { websiteType: body.websiteType, websiteName: body.websiteName, description: body.description.trim(), requiredPages, references: body.references, additional: body.additional },
      timeline: body.timeline, customDeadline: body.customDeadline, projectPrice, finalPrice, advance, remaining: finalPrice - advance,
      advanceAcknowledged: body.advanceAcknowledged === 'true', referenceFiles: (req.files?.referenceFiles || []).map(fileInfo), paymentReceipt: fileInfo(req.files?.paymentReceipt?.[0]),
    })

    try {
      const sent = await sendNotification(doc)
      if (sent) { doc.emailStatus = 'sent'; await doc.save() }
      else { doc.emailStatus = 'failed'; await doc.save() }
    } catch (error) {
      doc.emailStatus = 'failed'; await doc.save()
      console.error('Email delivery failed:', error.message)
    }

    return res.status(201).json({ requestId: doc.requestId, websiteType: doc.requirements.websiteType, timeline: doc.timeline === 'Custom Deadline' ? doc.customDeadline : doc.timeline, projectPrice: doc.projectPrice, advance: doc.advance, message: 'Your project request was saved successfully.' })
  } catch (error) {
    console.error(error)
    return res.status(error instanceof multer.MulterError || error.message === 'Unsupported file type' ? 400 : 500).json({ message: error instanceof multer.MulterError ? 'File upload failed.' : error.message === 'Unsupported file type' ? error.message : 'Unable to save your request. Please try again.' })
  }
})

app.use((error, _req, res, _next) => res.status(error.status || 500).json({ message: error.message || 'Unexpected server error' }))

connectDatabase().then(() => app.listen(port, () => console.log(`WebCraft Studio API listening on port ${port}`))).catch((error) => { console.error(error.message); process.exit(1) })
