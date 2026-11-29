
import { useMemo, useState } from 'react'
import {
  ArrowRight, BriefcaseBusiness, Check, ChevronDown, Code2,
  GraduationCap, LayoutDashboard, LocateFixed, Menu,
  MonitorSmartphone, Rocket, ShieldCheck, ShoppingBag,
  Sparkles, Upload, UserRound, X
} from 'lucide-react'
import './App.css'

const services = [
  { icon: LayoutDashboard, title: 'Portfolio Websites', text: 'Personal portfolios that showcase work, skills and achievements with impact.' },
  { icon: BriefcaseBusiness, title: 'Business Websites', text: 'Conversion-focused websites that build credibility and grow your brand.' },
  { icon: GraduationCap, title: 'Student Project Websites', text: 'Complete, presentable projects for coursework, submissions and demos.' },
  { icon: Rocket, title: 'Landing Pages', text: 'Fast, persuasive pages designed to turn campaign traffic into leads.' },
  { icon: ShoppingBag, title: 'E-commerce Websites', text: 'Modern stores with polished product journeys and easy administration.' },
  { icon: UserRound, title: 'Personal Websites', text: 'Unique digital homes for creators, professionals and personal brands.' },
  { icon: Code2, title: 'Custom Web Applications', text: 'Tailored dashboards and tools built around your exact workflow.' },
]

const faqs = [
  ['How do I order a website?', 'Choose the Build My Website button, complete the requirements form, and submit it for team review.'],
  ['How much advance payment is required?', 'A 30% advance is required after the project scope and agreed price are confirmed.'],
  ['Why is 30% advance payment required?', 'It reserves development time and allows our team to begin the approved work.'],
  ['How many days will it take to build my website?', 'Typical timelines range from 3 to 30 days, subject to project complexity and our confirmation.'],
  ['Can I request a custom design?', 'Yes. Share your preferred colors, pages, features and reference links in the form.'],
  ['Can students order websites?', 'Absolutely. We support student coursework, portfolios and college projects.'],
  ['Can professionals and businesses order websites?', 'Yes. We build solutions for independent professionals, teams and organizations.'],
  ['What happens after I submit my form?', 'We review the details, confirm feasibility and pricing, then contact you with the next steps.'],
  ['Can I make changes after development starts?', 'Small adjustments are possible; major scope changes may require revised timing and pricing.'],
  ['How will I receive my completed website?', 'Depending on the agreement, we provide source files or deploy the website to a selected host.'],
]

const initialForm = {
  fullName: '',
  mobile: '',
  email: '',
  category: 'Student',
  designation: '',
  collegeName: '',
  companyName: '',
  city: '',
  state: '',
  country: '',
  websiteType: 'Portfolio',
  websiteName: '',
  description: '',
  requiredPages: [],
  references: '',
  additional: '',
  timeline: '7 Days',
  customDeadline: '',
  projectPrice: 500,
  locationText: '',
  advanceAcknowledged: false,
  transactionId: '',
}

function App() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [openFaq, setOpenFaq] = useState(0)
  const [form, setForm] = useState(initialForm)
  const [files, setFiles] = useState([])
  const [receipt, setReceipt] = useState(null)
  const [locationStatus, setLocationStatus] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [success, setSuccess] = useState(null)
  const [transactionId, setTransactionId] = useState('')
  const [adminKey, setAdminKey] = useState('')
  const [adminOrders, setAdminOrders] = useState([])
  const [adminLoading, setAdminLoading] = useState(false)
  const [qrFile, setQrFile] = useState(null)
  const [qrVersion, setQrVersion] = useState(Date.now())

  const advance = useMemo(
    () => Math.round(Number(form.projectPrice || 0) * 0.3),
    [form.projectPrice]
  )

  const remaining = Math.max(
    0,
    Number(form.projectPrice || 0) - advance
  )

  const update = (key, value) =>
    setForm(current => ({ ...current, [key]: value }))

  const togglePage = (page) =>
    setForm(current => ({
      ...current,
      requiredPages: current.requiredPages.includes(page)
        ? current.requiredPages.filter(item => item !== page)
        : [...current.requiredPages, page],
    }))

  const detectLocation = () => {
    if (!navigator.geolocation) {
      setLocationStatus('Geolocation is not supported by this browser.')
      return
    }

    setLocationStatus('Requesting location permission…')

    navigator.geolocation.getCurrentPosition(
      position => {
        const text = `Latitude ${position.coords.latitude.toFixed(5)}, Longitude ${position.coords.longitude.toFixed(5)}`
        update('locationText', text)
        setLocationStatus('Location detected. You can edit it below.')
      },
      error => {
        const messages = {
          1: 'Location permission was denied. Enter it manually.',
          2: 'Location is unavailable. Enter it manually.',
          3: 'Location request timed out. Enter it manually.',
        }
        setLocationStatus(messages[error.code] || 'Unable to detect location.')
      },
      {
        enableHighAccuracy: false,
        timeout: 10000,
        maximumAge: 300000,
      }
    )
  }

  const submitPayment = async () => {
    if (!success?.requestId) return
    if (!transactionId.trim()) return alert('Enter the payment transaction ID.')
    if (!receipt) return alert('Upload a payment screenshot.')

    const payload = new FormData()
    payload.append('transactionId', transactionId.trim())
    payload.append('paymentScreenshot', receipt)

    try {
      const response = await fetch(
        `/api/requests/${success.requestId}/payment`,
        { method: 'POST', body: payload }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Payment submission failed')
      }

      setSuccess(current => ({
        ...current,
        paymentStatus: data.paymentStatus,
      }))

      alert('Payment details submitted for verification.')
    } catch (error) {
      alert(error.message)
    }
  }

  const uploadQr = async () => {
    if (!adminKey) return alert('Enter the admin key.')
    if (!qrFile) return alert('Choose a payment QR image.')

    const payload = new FormData()
    payload.append('paymentQr', qrFile)

    try {
      const response = await fetch('/api/admin/payment-qr', {
        method: 'POST',
        headers: { 'x-admin-key': adminKey },
        body: payload,
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Unable to upload payment QR')
      }

      setQrFile(null)
      setQrVersion(Date.now())
      alert(data.message)
    } catch (error) {
      alert(error.message)
    }
  }

  const loadAdminOrders = async () => {
    if (!adminKey) return alert('Enter the admin key.')

    setAdminLoading(true)

    try {
      const response = await fetch('/api/admin/requests', {
        headers: { 'x-admin-key': adminKey },
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Unable to load orders')
      }

      setAdminOrders(data.requests)
    } catch (error) {
      alert(error.message)
    } finally {
      setAdminLoading(false)
    }
  }

  const updateAdminOrder = async (requestId, field, value) => {
    try {
      const response = await fetch(`/api/admin/requests/${requestId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-key': adminKey,
        },
        body: JSON.stringify({ [field]: value }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Unable to update order')
      }

      await loadAdminOrders()
    } catch (error) {
      alert(error.message)
    }
  }

  const submit = async (event) => {
    event.preventDefault()

    if (!/^\d{10,15}$/.test(form.mobile.replace(/\D/g, ''))) {
      return alert('Enter a valid mobile number (10–15 digits).')
    }

    if (!/^\S+@\S+\.\S+$/.test(form.email)) {
      return alert('Enter a valid email address.')
    }

    if (
      !form.fullName ||
      !form.description ||
      !form.city ||
      !form.state ||
      !form.country
    ) {
      return alert('Please complete all required fields.')
    }

    if (!form.advanceAcknowledged) {
      return alert('Please acknowledge the 30% advance requirement.')
    }

    setSubmitting(true)

    try {
      const payload = new FormData()

      Object.entries(form).forEach(([key, value]) => {
        payload.append(
          key,
          Array.isArray(value) ? JSON.stringify(value) : value
        )
      })

      files.forEach(file => payload.append('referenceFiles', file))

      if (receipt) {
        payload.append('paymentReceipt', receipt)
      }

      const response = await fetch('/api/requests', {
        method: 'POST',
        body: payload,
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.message || 'Submission failed')
      }

      setSuccess(data)
      setForm(initialForm)
      setFiles([])
      setReceipt(null)
      setTransactionId('')

      window.scrollTo({
        top: document.getElementById('confirmation')?.offsetTop || 0,
        behavior: 'smooth',
      })
    } catch (error) {
      alert(error.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <header className="nav-wrap">
        <nav className="nav container" aria-label="Main navigation">
          <a className="brand" href="#top">
            <span className="brand-mark"><Code2 size={21} /></span>
            WebCraft <b>Studio</b>
          </a>

          <button
            className="menu-button"
            onClick={() => setMenuOpen(!menuOpen)}
            aria-label="Toggle menu"
          >
            {menuOpen ? <X /> : <Menu />}
          </button>

          <div className={`nav-links ${menuOpen ? 'open' : ''}`}>
            <a href="#services" onClick={() => setMenuOpen(false)}>Services</a>
            <a href="#process" onClick={() => setMenuOpen(false)}>Process</a>
            <a href="#why-us" onClick={() => setMenuOpen(false)}>Why us</a>
            <a href="#faq" onClick={() => setMenuOpen(false)}>FAQ</a>
            <a className="nav-cta" href="#order">
              Start a project <ArrowRight size={16} />
            </a>
          </div>
        </nav>
      </header>

      <main id="top">
        {/* HERO */}
        <section className="hero-section">
          <div className="hero-glow hero-glow-one" />
          <div className="hero-glow hero-glow-two" />

          <div className="container hero-grid">
            <div className="hero-copy reveal">
              <div className="eyebrow">
                <Sparkles size={15} /> Custom digital experiences
              </div>

              <h1>Your Idea. <span>Our Code.</span><br />Your Website.</h1>

              <p>
                We design and develop custom websites tailored to your vision,
                goals and needs.
              </p>

              <div className="offer-banner">
                <span>Starting at <strong>₹500</strong></span>
                <span>First 10 confirmed customers get <strong>40% off</strong></span>
              </div>

              <div className="hero-actions">
                <a className="button button-primary" href="#order">
                  Build My Website <ArrowRight size={18} />
                </a>
                <a className="button button-secondary" href="#services">
                  Explore Our Services
                </a>
              </div>

              <div className="hero-proof">
                <div className="proof-avatars">
                  <span>S</span><span>A</span><span>K</span>
                </div>
                <div>
                  <b>Built for ambitious ideas</b>
                  <small>Students · Creators · Businesses</small>
                </div>
              </div>
            </div>

            <div className="hero-visual reveal">
              <div className="browser-card">
                <div className="browser-top">
                  <div className="browser-dots"><i /><i /><i /></div>
                  <div className="browser-url">webcraft.site</div>
                </div>

                <div className="browser-body">
                  <div className="mini-nav">
                    <b>Studio</b><span /><span /><div>Menu</div>
                  </div>

                  <div className="mini-hero">
                    <div>
                      <small>YOUR NEXT BIG IDEA</small>
                      <h3>Made to stand<br /><em>out.</em></h3>
                      <div className="mini-button">Discover</div>
                    </div>
                    <div className="mini-art">
                      <div className="orb" />
                      <div className="grid-lines" />
                    </div>
                  </div>

                  <div className="mini-stats">
                    <div><strong>100%</strong><small>Custom</small></div>
                    <div><strong>24/7</strong><small>Focus</small></div>
                    <div><strong>Fast</strong><small>Delivery</small></div>
                  </div>
                </div>
              </div>

              <div className="floating-badge badge-one">
                <MonitorSmartphone size={19} />
                <div><small>Responsive</small><b>Every device</b></div>
              </div>

              <div className="floating-badge badge-two">
                <ShieldCheck size={19} />
                <div><small>Quality</small><b>Production ready</b></div>
              </div>
            </div>
          </div>
        </section>

        {/* SERVICES */}
        <section className="section" id="services">
          <div className="container">
            <div className="section-heading">
              <div>
                <span className="kicker">What we build</span>
                <h2>Solutions for every idea</h2>
              </div>
              <p>
                From a simple profile to a complete digital platform,
                every project is thoughtfully crafted.
              </p>
            </div>

            <div className="services-grid">
              {services.map(({ icon: Icon, title, text }) => (
                <article className="service-card" key={title}>
                  <div className="service-icon"><Icon size={24} /></div>
                  <h3>{title}</h3>
                  <p>{text}</p>
                  <a href="#order" aria-label={`Request ${title}`}>
                    Learn more <ArrowRight size={15} />
                  </a>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* PROCESS */}
        <section className="section process-section" id="process">
          <div className="container">
            <div className="center-heading">
              <span className="kicker">Simple process</span>
              <h2>From brief to launch</h2>
              <p>Clear steps. Transparent communication. No surprises.</p>
            </div>

            <div className="process-grid">
              {[
                ['01', 'Submit Your Requirements', 'Tell us your idea, pages, features and preferred design.'],
                ['02', 'Confirm Your Project and Price', 'We review the scope and share a clear, agreed estimate.'],
                ['03', 'Pay 30% Advance', 'Secure your place in our delivery queue after confirmation.'],
                ['04', 'We Build and Deliver', 'We develop, refine and deliver your completed website.'],
              ].map(([number, title, text]) => (
                <article className="process-card" key={number}>
                  <span>{number}</span>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* WHY US */}
        <section className="section" id="why-us">
          <div className="container why-grid">
            <div className="why-copy">
              <span className="kicker">Why WebCraft</span>
              <h2>Built around you,<br />not a template.</h2>
              <p>
                We combine considered design with reliable development
                to create websites that feel intentional and perform beautifully.
              </p>
              <a className="text-link" href="#order">
                Start your project <ArrowRight size={17} />
              </a>
            </div>

            <div className="benefits-grid">
              {[
                ['Custom-made websites', 'Designed from your brief, not recycled.'],
                ['Responsive design', 'Perfect across mobile, tablet and desktop.'],
                ['Affordable pricing', 'Clear estimates shaped to your budget.'],
                ['On-time delivery', 'Timelines confirmed before development starts.'],
                ['Customer-focused design', 'Your users and goals guide every decision.'],
                ['Transparent process', 'Regular updates and no hidden surprises.'],
              ].map(([title, text]) => (
                <div className="benefit" key={title}>
                  <span><Check size={17} /></span>
                  <div><h3>{title}</h3><p>{text}</p></div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ORDER FORM */}
        <section className="section order-section" id="order">
          <div className="container">
            {success ? (
              <div className="confirmation" id="confirmation">
                <div className="success-icon"><Check size={34} /></div>
                <span className="kicker">Submission successful</span>
                <h2>Your project request is with us</h2>
                <p>Thank you. Our team will review your requirements and contact you.</p>

                <div className="confirmation-grid">
                  <div><small>Request ID</small><strong>{success.requestId}</strong></div>
                  <div><small>Website type</small><strong>{success.websiteType}</strong></div>
                  <div><small>Timeline</small><strong>{success.timeline}</strong></div>
                  <div><small>Estimated price</small><strong>₹{success.projectPrice?.toLocaleString('en-IN')}</strong></div>
                  <div><small>30% advance</small><strong>₹{success.advance?.toLocaleString('en-IN')}</strong></div>
                </div>

                <div className="payment-submission">
                  <h3>Submit advance payment</h3>

                  <label>
                    Transaction / UTR ID
                    <input
                      value={transactionId}
                      onChange={e => setTransactionId(e.target.value)}
                      placeholder="Enter transaction or UTR ID"
                    />
                  </label>

                  <label className="receipt-upload">
                    <Upload size={18} /> Upload payment screenshot
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,.pdf"
                      onChange={e => setReceipt(e.target.files[0] || null)}
                    />
                  </label>

                  <button
                    type="button"
                    className="button button-primary"
                    onClick={submitPayment}
                  >
                    Submit Payment Details
                  </button>
                </div>

                <button
                  className="button button-primary"
