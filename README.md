# WebCraft Studio

A complete responsive React website for a custom web development service, with an Express, MongoDB and Nodemailer backend.

## Structure

- `src/App.jsx` — landing page, form and confirmation flow
- `src/App.css` — responsive premium visual system
- `server/index.js` — Express API, validation, uploads and email
- `server/models/ProjectRequest.js` — Mongoose request model
- `public/payment-qr.png` — replace with the real payment QR
- `server/uploads/` — runtime uploaded files
- `.env.example` — environment variable template

## Install

```powershell
npm install
```

Use MongoDB locally or MongoDB Atlas.

## Configure

Copy `.env.example` to `.env` and set `MONGODB_URI`, `BUSINESS_EMAIL`, SMTP settings and `MAIL_FROM`. Set `CLIENT_URL=http://localhost:5173` locally. Never expose SMTP credentials in frontend code.

Gmail users can use an App Password as `SMTP_PASS`; a normal account password will not work for SMTP in most configurations.

## Run

Open two terminals:

```powershell
npm run dev
npm run dev:server
```

Frontend: `http://localhost:5173`  
API: `http://localhost:5000/api`

Vite proxies `/api` to the Express server during development.

## Payment QR

Replace `public/payment-qr.png` with the real QR image while keeping the filename. The form displays the QR image only. It intentionally does not display UPI IDs, account numbers or personal mobile numbers, and submissions are not marked as verified.

## Test

1. Start MongoDB and both servers.
2. Open `http://localhost:5173` and complete the project form.
3. Submit and verify the request ID and confirmation panel.
4. Verify the MongoDB `projectrequests` collection and, if configured, the business email inbox.

Uploads accept JPG, PNG, WebP, PDF and DOC/DOCX files up to 5 MB each.

## Build and deployment

```powershell
npm run build
npm run preview
```

Deploy `dist/` to a static host and deploy `server/` to a Node.js host. Set all production environment variables on the backend host, configure `CLIENT_URL`, and route `/api/*` to Express. Recommended hosts include Vercel/Netlify for the frontend and Render/Railway for the API and MongoDB/Atlas database.
