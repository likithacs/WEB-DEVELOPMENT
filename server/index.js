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
import dotenv from 'dotenv'
import ProjectRequest from './models/ProjectRequest.js'

dotenv.config({ quiet: true })

const app = express()
const port = Number(process.env.PORT || 5000)

app.use(helmet({ crossOriginResourcePolicy: false }))

const configuredOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map(origin => origin.trim())
  .filter(Boolean)

app.use(cors({
  origin(origin, callback) {
    if (!origin || configuredOrigins.includes(origin)) {
      return callback(null, true)
    }
    return callback(new Error('Origin not allowed by CORS'))
  },
  methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'x-admin-key'],
}))

app.use(express.json({ limit: '1mb' }))
app.use(express.urlencoded({ extended: true }))

// UPLOAD FOLDERS
const uploadDir = path.resolve('server/uploads')
const publicDir = path.resolve('public')

fs.mkdirSync(uploadDir, { recursive: true })
fs.mkdirSync(publicDir, { recursive: true })

// FILE STORAGE
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    cb(
      null,
      `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${path.extname(file.originalname).toLowerCase()}`
    )
  },
})

const allowedTypes = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
])

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 6 },
  fileFilter: (_req, file, cb) => {
    if (allowedTypes.has(file.mimetype)) {
      cb(null, true)
    } else {
      cb(new Error('Unsupported file type'))
    }
  },
})

const fileInfo = file => file ? {
  originalName: file.originalname,
  storedName: file.filename,
  mimeType: file.mimetype,
  size: file.size,
} : null

// RATE LIMITER: 20 ATTEMPTS / 15 MINUTES
const submissionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: 'Too many requests. Please try again later.',
  },
})

// DATABASE
let databaseReady = false

mongoose.connection.on('connected', () => {
  databaseReady = true
  console.log('MongoDB connected')
})

mongoose.connection.on('disconnected', () => {
  databaseReady = false
  console.warn('MongoDB disconnected')
})

mongoose.connection.on('error', error => {
  databaseReady = false
  console.error('MongoDB error:', error.message)
})

async function connectDatabase() {
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI is not configured')
  }

  await mongoose.connect(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 5000,
    maxPoolSize: 10,
  })

  databaseReady = mongoose.connection.readyState === 1
}

// EMAIL
function createTransporter() {
  const clean = value =>
    String(value || '').trim().replace(/^['"]|['"]$/g, '')

  const smtpUser = clean(process.env.SMTP_USER)
  const smtpPass = clean(process.env.SMTP_PASS).replace(/\s+/g, '')
  const smtpHost = clean(process.env.SMTP_HOST)

  if (!smtpHost || !smtpUser || !smtpPass) {
    return null
  }

  const smtpPort = Number(process.env.SMTP_PORT || 587)
  const secure =
    clean(process.env.SMTP_SECURE).toLowerCase() === 'true' ||
    smtpPort === 465

  return nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure,
    auth: {
      user: smtpUser,
      pass: smtpPass,
    },
  })
}

const NOTIFICATION_RECIPIENT = 'cslikitha17@gmail.com'

async function sendNotification(doc) {
  const transporter = createTransporter()
  if (!transporter) throw new Error('SMTP is not configured')

  const registrationDate = new Date(doc.createdAt || Date.now())
    .toLocaleString('en-IN', {
      dateStyle: 'full',
      timeStyle: 'long',
      timeZone: 'Asia/Kolkata',
    })

  const text = `
NEW WEBCRAFT STUDIO PROJECT

Request ID: ${doc.requestId}
Date: ${registrationDate}

PERSONAL DETAILS
Name: ${asText(doc.personal.fullName)}
Mobile: ${asText(doc.personal.mobile)}
Email: ${asText(doc.personal.email)}
Category: ${asText(doc.personal.category)}
Designation: ${asText(doc.personal.designation)}
College: ${asText(doc.personal.collegeName)}
Company: ${asText(doc.personal.companyName)}
City: ${asText(doc.personal.city)}
State: ${asText(doc.personal.state)}
Country: ${asText(doc.personal.country)}
Location: ${asText(doc.personal.locationText)}

PROJECT DETAILS
Website type: ${asText(doc.requirements.websiteType)}
Website name: ${asText(doc.requirements.websiteName)}
Description: ${asText(doc.requirements.description)}
Additional requirements: ${asText(doc.requirements.additional)}
Pages: ${formatList(doc.requirements.requiredPages)}
References: ${asText(doc.requirements.references)}

PROJECT PRICE
Original price: INR ${doc.projectPrice}
Final price: INR ${doc.finalPrice}
Advance: INR ${doc.advance}
Remaining: INR ${doc.remaining}
Discount: ${doc.discountApplied ? doc.discountPercent + '%' : 'No discount'}

DELIVERY
Timeline: ${asText(doc.timeline)}
Custom deadline: ${asText(doc.customDeadline)}

PAYMENT
Transaction ID: ${asText(doc.transactionId)}
Payment status: ${asText(doc.paymentStatus)}
Payment receipt: ${doc.paymentReceipt?.originalName || 'Not provided'}

REFERENCE FILES
${formatFiles(doc.referenceFiles || [])}
`

  const attachments = []

  for (const file of [
    ...(doc.referenceFiles || []),
    ...(doc.paymentReceipt ? [doc.paymentReceipt] : []),
  ]) {
    const filePath = absoluteUpload(file)
    if (filePath && fs.existsSync(filePath)) {
      attachments.push({
        filename: file.originalName,
        path: filePath,
      })
    }
  }

  await transporter.sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to: NOTIFICATION_RECIPIENT,
    replyTo: doc.personal.email,
    subject: `New project ${doc.requestId} - ${doc.requirements.websiteType}`,
    text,
    attachments,
  })

  return true
}

async function sendPaymentNotification(doc) {
  const transporter = createTransporter()
  if (!transporter) throw new Error('SMTP is not configured')

  const attachments = []
  const filePath = absoluteUpload(doc.paymentReceipt)

  if (filePath && fs.existsSync(filePath)) {
    attachments.push({
      filename: doc.paymentReceipt.originalName,
      path: filePath,
    })
  }

  const text = `
PAYMENT SUBMISSION

Request ID: ${doc.requestId}
Name: ${doc.personal.fullName}
Email: ${doc.personal.email}
Mobile: ${doc.personal.mobile}
Transaction ID: ${asText(doc.transactionId)}
Payment status: ${doc.paymentStatus}
Submitted: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
`

  await transporter.sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to: NOTIFICATION_RECIPIENT,
    replyTo: doc.personal.email,
    subject: `Payment submission - ${doc.requestId}`,
    text,
    attachments,
  })
}

// HEALTH CHECK
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    database: mongoose.connection.readyState === 1
      ? 'connected'
      : 'disconnected',
    email: createTransporter() ? 'configured' : 'not-configured',
  })
})

app.use('/api/uploads', express.static(uploadDir))
app.use(express.static(publicDir))

// ADMIN
function requireAdmin(req, res, next) {
  const adminSecret = process.env.ADMIN_SECRET

  if (!adminSecret) {
    return res.status(503).json({
      message: 'Admin access is not configured.',
    })
  }

  if (req.get('x-admin-key') !== adminSecret) {
    return res.status(401).json({
      message: 'Invalid admin key.',
    })
  }

  next()
}

// PAYMENT QR
const qrUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, publicDir),
    filename: (_req, _file, cb) => cb(null, 'payment-qr.png'),
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
      cb(null, true)
    } else {
      cb(new Error('Upload a JPG, PNG or WebP QR image'))
    }
  },
})

app.post('/api/admin/payment-qr', requireAdmin, qrUpload.single('paymentQr'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({
      message: 'Payment QR image is required.',
    })
  }

  res.json({
    message: 'Payment QR updated successfully.',
    url: '/payment-qr.png',
  })
})

// ADMIN REQUEST LIST
app.get('/api/admin/requests', requireAdmin, async (_req, res) => {
  try {
    const requests = await ProjectRequest.find()
      .sort({ createdAt: -1 })
      .lean()

    res.json({ requests })
  } catch (error) {
    console.error(error)
    res.status(500).json({ message: 'Unable to load requests.' })
  }
})

// ADMIN UPDATE
app.patch('/api/admin/requests/:requestId', requireAdmin, async (req, res) => {
  try {
    const allowedStatus = [
      'New',
      'Reviewing',
      'Confirmed',
      'In Progress',
      'Delivered',
      'Cancelled',
    ]

    const allowedPayment = [
      'Pending',
      'Submitted',
      'Verified',
      'Rejected',
    ]

    const updates = {}

    if (allowedStatus.includes(req.body.status)) {
      updates.status = req.body.status
    }

    if (allowedPayment.includes(req.body.paymentStatus)) {
      updates.paymentStatus = req.body.paymentStatus
    }

    const request = await ProjectRequest.findOne({
      requestId: req.params.requestId,
    })

    if (!request) {
      return res.status(404).json({ message: 'Order not found.' })
    }

    // FIRST 10 CONFIRMED BOOKINGS GET 40% OFF
    if (req.body.status === 'Confirmed' && !request.discountApplied) {
      const discountedCount = await ProjectRequest.countDocuments({
        discountApplied: true,
        status: { $in: ['Confirmed', 'In Progress', 'Delivered'] },
      })

      if (discountedCount < 10) {
        updates.discountApplied = true
        updates.discountPercent = 40
        updates.finalPrice = Math.round(Number(request.projectPrice) * 0.60)
      } else {
        updates.discountApplied = false
        updates.discountPercent = 0
        updates.finalPrice = Number(request.projectPrice)
      }
    }

    if (req.body.status === 'Confirmed' && request.discountApplied) {
      updates.finalPrice = request.finalPrice
    }

    if (updates.finalPrice !== undefined) {
      updates.advance = Math.round(updates.finalPrice * 0.30)
      updates.remaining = updates.finalPrice - updates.advance
    }

    if (updates.paymentStatus === 'Verified') {
      updates.paymentVerifiedAt = new Date()
    }

    const doc = await ProjectRequest.findOneAndUpdate(
      { requestId: req.params.requestId },
      updates,
      { new: true, runValidators: true }
    )

    res.json({
      requestId: doc.requestId,
      status: doc.status,
      paymentStatus: doc.paymentStatus,
      projectPrice: doc.projectPrice,
      finalPrice: doc.finalPrice,
      advance: doc.advance,
      remaining: doc.remaining,
      discountApplied: doc.discountApplied,
      discountPercent: doc.discountPercent,
    })
  } catch (error) {
    console.error(error)
    res.status(500).json({ message: 'Unable to update order.' })
  }
})

// PAYMENT SUBMISSION
app.post('/api/requests/:requestId/payment', submissionLimiter, upload.single('paymentScreenshot'), async (req, res) => {
  try {
    const transactionId = String(req.body.transactionId || '').trim()

    if (!transactionId) {
      return res.status(400).json({ message: 'Transaction ID is required.' })
    }

    if (!req.file) {
      return res.status(400).json({ message: 'Payment screenshot is required.' })
    }

    const doc = await ProjectRequest.findOne({
      requestId: req.params.requestId,
    })

    if (!doc) {
      return res.status(404).json({ message: 'Order not found.' })
    }

    doc.transactionId = transactionId
    doc.paymentReceipt = fileInfo(req.file)
    doc.paymentStatus = 'Submitted'

    await doc.save()

    let emailStatus = 'sent'

    try {
      await sendPaymentNotification(doc)
    } catch (error) {
      emailStatus = 'failed'
      console.error('Payment email failed:', error.message)
    }

    res.json({
      requestId: doc.requestId,
      paymentStatus: doc.paymentStatus,
      emailStatus,
      message: emailStatus === 'sent'
        ? 'Payment submitted successfully for verification.'
        : 'Payment saved, but email notification failed.',
    })
  } catch (error) {
    console.error(error)
    res.status(500).json({ message: 'Unable to submit payment.' })
  }
})

// PROJECT REGISTRATION
app.post('/api/requests', submissionLimiter, upload.fields([
  { name: 'referenceFiles', maxCount: 5 },
  { name: 'paymentReceipt', maxCount: 1 },
]), async (req, res) => {
  try {
    if (!databaseReady) {
      return res.status(503).json({
        message: 'Database unavailable. Please try again shortly.',
      })
    }

    const body = req.body

    let requiredPages = []

    try {
      requiredPages = JSON.parse(body.requiredPages || '[]')
    } catch {
      requiredPages = []
    }

    if (!Array.isArray(requiredPages)) {
      requiredPages = []
    }

    const mobile = String(body.mobile || '').replace(/\D/g, '')
    const email = String(body.email || '').trim().toLowerCase()

    if (
      !body.fullName ||
      !mobile ||
      !/^\S+@\S+\.\S+$/.test(email) ||
      !body.description ||
      !body.city ||
      !body.state ||
      !body.country ||
      !body.designation
    ) {
      return res.status(400).json({
        message: 'Please complete all required fields.',
      })
    }

    if (mobile.length < 10 || mobile.length > 15) {
      return res.status(400).json({
        message: 'Enter a valid mobile number.',
      })
    }

    if (
      !body.advanceAcknowledged ||
      body.advanceAcknowledged === 'false'
    ) {
      return res.status(400).json({
        message: 'Advance payment acknowledgement is required.',
      })
    }

    const projectPrice = Math.max(
      500,
      Number(body.projectPrice || 500)
    )

    if (!Number.isFinite(projectPrice)) {
      return res.status(400).json({
        message: 'Invalid project price.',
      })
    }

    const finalPrice = projectPrice
    const advance = Math.round(finalPrice * 0.30)

    // DUPLICATE CHECK
    const duplicate = await ProjectRequest.findOne({
      'personal.email': email,
      'personal.mobile': mobile,
      'requirements.description': String(body.description).trim(),
      createdAt: {
        $gte: new Date(Date.now() - 10 * 60 * 1000),
      },
    }).sort({ createdAt: -1 })

    if (duplicate) {
      return res.status(200).json({
        requestId: duplicate.requestId,
        websiteType: duplicate.requirements.websiteType,
        timeline: duplicate.timeline === 'Custom Deadline'
          ? duplicate.customDeadline
          : duplicate.timeline,
        projectPrice: duplicate.projectPrice,
        advance: duplicate.advance,
        message: 'Your recent identical request already exists.',
      })
    }

    const requestId = `WC-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`

    const doc = await ProjectRequest.create({
      requestId,

      personal: {
        fullName: body.fullName.trim(),
        mobile,
        email,
        category: body.category,
        designation: body.designation,
        collegeName: body.collegeName,
        companyName: body.companyName,
        city: body.city,
        state: body.state,
        country: body.country,
        locationText: body.locationText,
      },

      requirements: {
        websiteType: body.websiteType,
        websiteName: body.websiteName,
        description: body.description.trim(),
        requiredPages,
        references: body.references,
        additional: body.additional,
      },

      timeline: body.timeline,
      customDeadline: body.customDeadline,
      projectPrice,
      finalPrice,
      advance,
      remaining: finalPrice - advance,
      advanceAcknowledged: body.advanceAcknowledged === 'true',
      referenceFiles: (req.files?.referenceFiles || []).map(fileInfo),
      paymentReceipt: fileInfo(req.files?.paymentReceipt?.[0]),
    })

    try {
      await sendNotification(doc)
      doc.emailStatus = 'sent'
    } catch (error) {
      doc.emailStatus = 'failed'
      console.error('Email delivery failed:', error.message)
    }

    await doc.save()

    return res.status(201).json({
      requestId: doc.requestId,
      websiteType: doc.requirements.websiteType,
      timeline: doc.timeline === 'Custom Deadline'
        ? doc.customDeadline
        : doc.timeline,
      projectPrice: doc.projectPrice,
      advance: doc.advance,
      emailStatus: doc.emailStatus,
      message: doc.emailStatus === 'sent'
        ? 'Project request saved and notification sent.'
        : 'Project request saved, but email notification failed.',
    })
  } catch (error) {
    console.error('Registration error:', error)

    return res.status(
      error instanceof multer.MulterError ||
      error.message === 'Unsupported file type'
        ? 400
        : 500
    ).json({
      message:
        error instanceof multer.MulterError
          ? 'File upload failed.'
          : error.message === 'Unsupported file type'
            ? error.message
            : 'Unable to save your request. Please try again.',
    })
  }
})

// ERROR HANDLER
app.use((error, _req, res, _next) => {
  console.error('Server error:', error.message)

  res.status(error.status || 500).json({
    message: error.message || 'Unexpected server error.',
  })
})

// START SERVER
async function startServer() {
  try {
    await connectDatabase()

    app.listen(port, () => {
      console.log(`WebCraft Studio API running on port ${port}`)
    })
  } catch (error) {
    console.error('Database startup failed:', error.message)
    process.exitCode = 1
  }
}

startServer()

// HELPERS
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>'"]/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    "'": '&#39;',
    '"': '&quot;',
  })[character])
}

function asText(value, fallback = 'Not provided') {
  const text = String(value ?? '').trim()
  return text || fallback
}

function formatFiles(files = []) {
  if (!files.length) return 'None'

  return files.map(file =>
    `${file.originalName} (${file.mimeType}, ${file.size} bytes)`
  ).join('\n')
}

function formatList(value) {
  if (Array.isArray(value)) {
    return value.length ? value.join(', ') : 'None selected'
  }

  return asText(value, 'None')
}

function absoluteUpload(file) {
  return file?.storedName
    ? path.join(uploadDir, file.storedName)
    : null
}