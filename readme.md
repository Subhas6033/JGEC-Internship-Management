# JGEC Internship Management Portal

A role-based web portal for managing internship applications and No Objection Certificates (NOCs) at Jalpaiguri Government Engineering College (JGEC). It supports Students, Training and Placement Officers (TPOs), Single Point of Contact users (SPOCs), and Administrators.

## What the portal does

- Students create accounts, verify login with an emailed OTP, submit internship applications, track their review status, and manage documents and NOCs.
- Students can apply to an organisation already in the portal or choose **Others** and submit its name, website, email, and location. A new organisation record is created as part of application submission.
- TPOs review applications and either approve, reject, or send them back with selected fields that need changes.
- SPOCs review applications forwarded by TPOs, can request corrections on selected fields, and generate single or bulk NOCs.
- When a student resubmits a SPOC-returned application, it goes directly back to SPOC review. TPO-returned applications go to the TPO queue.
- Notifications are stored per recipient. Student, TPO, and SPOC notification views support read state; SPOC notifications link to the related application or NOC area.
- Administrators manage staff and students, view analytics, and review NOCs. An internship-drive screen is present as a client-side prototype; its sample data is not persisted by a server API.

The fields reviewers can request for correction are start date, end date, work locations, “Apply to” contact person, internship role, mode of internship, and internship type.

### Application workflow at a glance

```mermaid
flowchart LR
  Student --> TPOReview[TPO review]
  TPOReview -->|Approve| SPOCReview[SPOC review]
  TPOReview -->|Send back| StudentFix[Student updates requested fields]
  StudentFix -->|Resubmit to TPO| TPOReview
  SPOCReview -->|Send back| StudentFix2[Student updates requested fields]
  StudentFix2 -->|Resubmit directly to SPOC| SPOCReview
  SPOCReview -->|Approve| NOC[NOC and Admin review]
  TPOReview -->|Reject| Rejected
  SPOCReview -->|Reject| Rejected
```

The dashboard charts cover application trends and status, placement progress, organisation/semester distributions, NOC coverage, and admin analytics. See the [product chart catalog](docs/prd.md#dashboard-charts) for the chart-by-role list and [architecture](docs/architecture.md#dashboard-chart-data) for the data flow.

## Roles

| Role | Main areas |
|---|---|
| Student | Applications, application tracking, documents, NOCs, notifications, profile, settings |
| TPO | Department dashboard, application review, organisation list, statistics, notifications, profile and settings |
| SPOC | Dashboard, forwarded applications, NOC generation, experience certificates, notifications, profile and settings |
| Admin | Dashboard, students, staff, departments, organisations, internship drives, analytics, NOC management and settings |

The backend applies authentication and role checks to protected routes. Frontend route guards are not a substitute for backend authorization.

## Technology

- **Client:** React 19, Vite, React Router, Redux Toolkit, TanStack Query, Axios, Tailwind CSS 4, Motion, Chart.js
- **Server:** Node.js (root package declares Node `>=18`), Express 5, Mongoose 9
- **Database:** MongoDB
- **Integrations:** Cloudinary for user documents, Google Drive for NOC PDFs, Nodemailer for email, PDFKit for PDF generation

## Repository layout

```text
Client/                 React application
  src/Pages/             Public, auth, and role-specific pages
  src/Services/          API clients and React Query hooks
  src/Store/             Redux store and authentication state
  src/Components/        Shared UI and role navigation
Server/                 Express application
  app.js                 Middleware and API route mounting
  index.js               Environment loading, database connection, listener
  config/                Database, authentication, and application settings
  middlewares/           Authentication, role, upload, and error handling
  models/                Mongoose schemas
  routes/                Express route definitions
  services/              Controllers and business logic
  utils/                 Token, email, storage, and shared helpers
docs/                   Product, architecture, and deployment documentation
test/                   Jest unit, integration, regression, smoke, and mail tests
```

## Local development

Prerequisites: Node.js/npm, MongoDB, and credentials for the integrations required by the code paths you intend to use. The server loads `Server/.env`; the client reads `Client/.env`.

1. Configure the environment variables described in [Deployment and setup](docs/deployment.md). Never copy real credentials into documentation or source control.
2. Install and start the server in one terminal:

   ```bash
   cd Server
   npm ci
   npm run dev
   ```

3. Install and start the client in another terminal:

   ```bash
   cd Client
   npm ci
   npm run dev
   ```

The server requires `PORT`, `CORS_ORIGIN`, and the MongoDB URL selected by `NODE_ENV`. The Vite client uses `VITE_API_BASE_URL`; if omitted, its code defaults to `http://localhost:5850/api/v1`.

## Useful commands

Run commands from the indicated directory.

| Directory | Command | Purpose |
|---|---|---|
| `Client` | `npm run dev` | Start Vite development server |
| `Client` | `npm run build` | Build the client |
| `Client` | `npm run lint` | Run ESLint |
| `Client` | `npm run preview` | Preview a client build |
| repository root | `npm test` | Run Jest tests |
| repository root | `npm run test:unit` | Run unit tests |
| repository root | `npm run test:integration` | Run integration tests |
| repository root | `npm run test:regression` | Run regression tests |
| repository root | `npm run test:smoke` | Run smoke tests |
| repository root | `npm run test:sendmail` | Run the mail test script |
| `Server` | `npm run dev` | Start the API with nodemon |

Playwright browser tests live in `Client/tests/e2e`; `Client/package.json` does not currently define a test script for them.

## API overview

The API is mounted under `/api/v1`. Key route groups include:

- Authentication: `/auth`
- Student applications: `/application/students`
- TPO and SPOC application review: `/applications`
- Student documents and notifications: `/student/documents`, `/student/notifications`
- TPO notifications: `/tpo/notifications`
- SPOC notifications and profile: `/spoc/notifications`, `/spoc/profile`
- Dashboards: `/dashboard/students`, `/dashboard/spoc`, `/tpo/dashboard`, `/admin/dashboard`
- Admin management and reporting: `/admin/student-management`, `/admin/staff-management`, `/admin/department-management`, `/admin/analytics`, `/admin/noc-management`
- Organisations: `/organisation`

See [the current product and API reference](docs/prd.md) for workflows and endpoint details. Route definitions in `Server/routes/` and mounts in `Server/app.js` are authoritative.

## Authentication overview

Role-specific login and registration endpoints live under `/api/v1/auth`. Login OTP challenges are emailed. Authenticated requests use a signed access token; refresh sessions are persisted in MongoDB and rotated through an HttpOnly cookie. The client restores auth state through the shared API client and Redux store. Cookie `Secure` and `SameSite` settings depend on `NODE_ENV`.

## Documentation

- [Product and API reference](docs/prd.md)
- [Architecture](docs/architecture.md)
- [Deployment and setup](docs/deployment.md)
- [Documentation index](docs/index.md)

## Operational notes

- There is no Docker or Compose configuration in this repository.
- `GET /` is the server welcome response; no dedicated health-check endpoint is defined.
- Keep environment files and credentials private. Do not commit `.env` files, tokens, passwords, or service-account material.
- Review and configure all external integrations before enabling flows that depend on them.

## License

The root `package.json` does not declare a license. Contact the repository maintainer for licensing and reuse terms.
