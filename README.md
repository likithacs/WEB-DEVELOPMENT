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

Copy `.env.example` to `.env` and set `MONGODB_URI`, the sender `SMTP_USER`, sender `SMTP_PASS`, and `MAIL_FROM`. Set `CLIENT_URL=http://localhost:5173` locally. Never expose SMTP credentials in frontend code.

Project notifications are configured to be delivered to `likithacs17@gmail.com`; this recipient is set in the backend and does not need to be changed in a public frontend file.

For Gmail SMTP, enable 2-Step Verification on the sender Google account, create a 16-character App Password under Google Account > Security > App passwords, and set it as `SMTP_PASS`. Use the sender Gmail address as `SMTP_USER` and sender address in `MAIL_FROM`. Do not use a normal Gmail password. Keep `.env` private and never commit it.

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

The frontend is deployed on Vercel. The existing Express API can be deployed from `render.yaml` as a free Render web service. Create a MongoDB Atlas database, then add its connection string and the SMTP/admin secrets when Render prompts for the `sync: false` values. Set `VITE_API_URL` in the Vercel project to the deployed Render service URL and redeploy the frontend.

The free Render filesystem is temporary. Requests saved in MongoDB persist, but uploaded files and payment QR changes stored on the service may be lost when it restarts or redeploys. Persistent file storage requires a paid disk or an external file-storage service.
