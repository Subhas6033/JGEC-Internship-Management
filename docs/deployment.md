# Deployment and local setup

This guide reflects the current Node/Express server and Vite client. There are no Docker, Compose, or checked-in deployment platform manifests in the repository. Adapt the commands to the hosting platform while preserving the environment and build requirements below.

## Requirements

- Node.js and npm. The root manifest declares Node `>=18`; use a Node release supported by the installed Vite version as well.
- MongoDB reachable from the server.
- Environment configuration for the integrations loaded by server modules. In particular, Cloudinary and Google Drive credentials are required by their current server modules, and email configuration is needed for OTP email delivery.

## Environment files

The server loads `Server/.env` from `Server/index.js` through `dotenv/config`. The Vite client reads `Client/.env` at build/development time. Never paste actual credentials into docs, commit `.env` files, or expose server secrets through `VITE_*` variables.

### Server variables

| Variable | Use | Notes |
|---|---|---|
| `PORT` | API listener port | Required by `Server/index.js`; no default is set there. |
| `NODE_ENV` | Environment mode | `production` selects `MONGO_PROD_URL`; other values select `MONGO_TEST_URL`. Also controls cookie and logo URL behavior. |
| `MONGO_PROD_URL` | Production MongoDB connection string | Used when `NODE_ENV=production`. |
| `MONGO_TEST_URL` | Non-production MongoDB connection string | Used otherwise. |
| `CORS_ORIGIN` | Allowed browser origin | Required by `Server/app.js`; configure the exact client origin. |
| `ACCESS_TOKEN_SECRET` | JWT signing and verification | Keep private and use a strong random value. |
| `ACCESS_TOKEN_EXPIRY` | JWT lifetime | Defaults to `15m` in token utility. |
| `ACCESS_TOKEN_ISSUER`, `ACCESS_TOKEN_AUDIENCE` | Optional JWT claims/validation | Set consistently for token creation and verification. |
| `REFRESH_TOKEN_EXPIRY_DAYS` | Refresh-session lifetime | Session service fallback is 7 days. |
| `REFRESH_TOKEN_GRACE_SECONDS` | Refresh rotation grace period | Session service fallback is 10 seconds. |
| `REFRESH_ROTATION_MIN_INTERVAL_SECONDS` | Minimum interval between rotations | Optional; fallback is 0. |
| `OTP_SECRET` | HMAC key for login OTP hashes | OTP service requires at least 32 characters. Keep private. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | SMTP connection for email | Mail is treated as configured only when host, user, and password are present. |
| `SMTP_SECURE`, `MAIL_FROM` | SMTP TLS behavior and sender | `MAIL_FROM` falls back to `SMTP_USER`. |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Signature/document uploads | The Cloudinary uploader validates these credentials. Keep the API secret private. |
| `CLOUDINARY_FOLDER` | Cloudinary folder prefix | Defaults to `jgec-internship`. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `GOOGLE_REFRESH_TOKEN` | Google Drive OAuth | Required by the current NOC storage module. Keep credentials private. |
| `GOOGLE_NOC_ROOT_FOLDER_ID` | Root folder for NOC storage | Required for NOC Drive operations. |
| `COLLEGE_MAILS` | Allowed email-domain configuration | Parsed as a JSON array by user models. Example shape: `["@example.edu"]`. |
| `TPO_ID`, `SPOC_ID`, `ADMIN_REGISTRATION_KEY` | Staff registration gates | Required for the corresponding registration path. Never publish their values. |
| `DEV_URL`, `PRODUCTION_URL` | Frontend links in password-reset messages | Set to the appropriate client origin per environment. |
| `DEV_SERVER_PUBLIC_URL`, `PROD_SERVER_PUBLIC_URL` | Public server base URLs in NOC templates | Set to the corresponding server origin. |
| `NOC_COLLEGE_LOGO_PATH`, `NOC_GOVT_LOGO_PATH` | Optional logo locations for NOC output | The template has local public-file fallbacks. |

### Client variable

| Variable | Use | Default |
|---|---|---|
| `VITE_API_BASE_URL` | API base URL used by Axios | `http://localhost:5850/api/v1` |

Vite embeds `VITE_*` values in browser assets. Do not put credentials or private keys in them.

### Example templates

Use placeholders in local templates and replace them only in your private environment:

```dotenv
# Server/.env (example shape only)
NODE_ENV=development
PORT=5850
CORS_ORIGIN=http://localhost:5173
MONGO_TEST_URL=<private-mongodb-uri>
ACCESS_TOKEN_SECRET=<private-random-secret>
OTP_SECRET=<private-random-secret-at-least-32-characters>
SMTP_HOST=<smtp-host>
SMTP_PORT=587
SMTP_USER=<smtp-user>
SMTP_PASS=<private-smtp-password>
CLOUDINARY_CLOUD_NAME=<cloud-name>
CLOUDINARY_API_KEY=<private-api-key>
CLOUDINARY_API_SECRET=<private-api-secret>
GOOGLE_CLIENT_ID=<oauth-client-id>
GOOGLE_CLIENT_SECRET=<private-oauth-client-secret>
GOOGLE_REDIRECT_URI=<registered-oauth-redirect-uri>
GOOGLE_REFRESH_TOKEN=<private-refresh-token>
GOOGLE_NOC_ROOT_FOLDER_ID=<drive-folder-id>
```

```dotenv
# Client/.env
VITE_API_BASE_URL=http://localhost:5850/api/v1
```

Do not save the literal placeholders above as working credentials. The checked-in `.env` files are intentionally not reproduced in this document.

## Install and run locally

From the repository root, install each package set using its lockfile:

```bash
cd Server
npm ci
npm run dev
```

In a second terminal:

```bash
cd Client
npm ci
npm run dev
```

The client Vite configuration and local environment determine the browser URL. Ensure `CORS_ORIGIN` matches the actual origin and `VITE_API_BASE_URL` points to the server's `/api/v1` base.

## Production deployment

1. Build the client with `cd Client && npm ci && npm run build`.
2. Serve the generated `Client/dist` directory from the chosen static host or web server, with SPA fallback to `index.html` for client-side routes.
3. Configure the API host with production `NODE_ENV`, `PORT`, `CORS_ORIGIN`, `MONGO_PROD_URL`, and all required integration variables through the hosting provider's secret manager.
4. Set `VITE_API_BASE_URL` to the public API `/api/v1` URL at client build time.
5. Serve both client and API over HTTPS. Configure `CORS_ORIGIN` to the exact trusted client origin.
6. Ensure Google Drive permissions allow the configured OAuth identity to access the NOC folder. Validate Cloudinary, SMTP, email redirect links, and NOC logo paths in the deployment environment.
7. Back up MongoDB and define retention, monitoring, and recovery procedures for the selected host.

The server applies Helmet, disables `x-powered-by`, allows credentialed CORS from `CORS_ORIGIN`, and parses JSON/URL-encoded request bodies with a 100 KB limit. The default root route is a welcome response, not a comprehensive readiness check.

## Upload behavior

- Registration signature upload accepts JPEG/JPG, PNG, or WebP and is limited to 100 KB.
- Shared document upload middleware accepts PNG/JPEG/WebP, PDF, DOC, or DOCX up to 5 MB.
- Internship experience-letter upload accepts PDF up to 5 MB.
- Uploaded files are held in memory by Multer before being processed/stored by their service. Configure memory and request limits appropriately for the host.

## Related manifests and scripts

- Root Jest configuration and tests: `package.json`, `jest.config.js`, `test/`
- Client: `Client/package.json` (`dev`, `build`, `lint`, `preview`)
- Server: `Server/package.json` (`dev`)
- Browser E2E tests: `Client/tests/e2e/` and `Client/playwright.config.js`

The Server package currently declares its Jest commands as comment-named script keys, so use the root test scripts for Jest. The Client package currently has no `test` script for Playwright.
