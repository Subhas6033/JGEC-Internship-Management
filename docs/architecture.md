# Architecture

## System shape

The repository contains a Vite/React browser client and an Express API backed by MongoDB through Mongoose. The client uses Redux Toolkit for authenticated-user state, TanStack Query for server state, Axios for API calls, and React Router for role routes. The API separates route definitions, middleware, controllers, services, models, and utilities.

```mermaid
flowchart LR
  Browser[React client] -->|REST /api/v1| API[Express API]
  Browser --> Redux[Redux auth state]
  Browser --> Query[TanStack Query cache]
  API --> Auth[Authentication middleware]
  Auth --> Role[Role middleware]
  Role --> Controller[Route handler / controller]
  Controller --> Service[Business service]
  Service --> Mongo[(MongoDB)]
  Service --> Cloudinary[Cloudinary]
  Service --> Drive[Google Drive]
  Service --> Mail[SMTP via Nodemailer]
```

The API's route mounts are defined in `Server/app.js`. It loads `.env` in `Server/index.js`, connects to MongoDB, and then listens on `PORT`. The root `GET /` returns a welcome response; there is no separate health route in the current route map.

## Client

`Client/src/main.jsx` sets up the browser router, Redux provider, TanStack Query provider, and lazy-loaded route pages. Role layouts live in `Client/src/Layout`. `ProtectedRoute` checks client-side access and the API independently authenticates protected requests.

| Directory | Responsibility |
|---|---|
| `Client/src/Pages` | Public pages, auth pages, role dashboards, workflows |
| `Client/src/Components` | Shared controls, navigation, role-specific components |
| `Client/src/Services` | Axios APIs, query hooks, and query mutations |
| `Client/src/Store` | Redux store and auth slice |
| `Client/src/Hooks` | Shared feature hooks |
| `Client/src/Animations` | Shared Motion animation variants |

The shared Axios client uses `VITE_API_BASE_URL` (default `http://localhost:5850/api/v1`), sends credentials, attaches the access token, and coordinates refresh attempts. TanStack Query owns API caching and refetching. Some pages use Motion variants for entry and viewport-triggered transitions.

## API request flow

```mermaid
sequenceDiagram
  participant UI as React page
  participant API as Axios client
  participant Auth as authenticateUser
  participant Role as requireRole
  participant Handler as Controller/service
  participant DB as MongoDB
  UI->>API: API request
  API->>Auth: Bearer access token + refresh cookie
  Auth->>Auth: Verify token and resolve user
  Auth->>Role: Set req.user
  Role->>Handler: Allow only configured role
  Handler->>DB: Read or write application data
  DB-->>Handler: Result
  Handler-->>UI: JSON response
```

`authenticateUser` establishes identity and `requireRole(...)` restricts role-specific routes. The API returns a shared response envelope through `APIRES`; errors are passed to centralized error middleware.

## Authentication and sessions

Login and registration are role-specific under `/api/v1/auth` for students, TPOs, SPOCs, and admins. OTP verification and resend endpoints are available per role. Successful authentication returns an access token and user data; refresh tokens are stored as hashes in MongoDB session records and issued in HttpOnly cookies.

The client restores authentication through `AuthBootstrap`, Redux, `/auth/me`, and `/auth/refresh-token`. Refresh requests rotate server-side session tokens. Logout revokes the refresh session. Cookie settings use `HttpOnly`, `Secure` in production, and `SameSite=strict` in production (`lax` otherwise). Authentication details and environment keys are in [Deployment and setup](deployment.md).

## Application workflow

```mermaid
stateDiagram-v2
  [*] --> submitted: Student submits
  submitted --> approved_by_tpo: TPO approves
  submitted --> update_required: TPO sends back
  update_required --> submitted: Student resubmits to TPO
  approved_by_tpo --> approved_by_spoc: SPOC approves
  approved_by_tpo --> update_required: SPOC sends back
  under_spoc_review --> update_required: SPOC sends back
  update_required --> under_spoc_review: Student resubmits to SPOC
  under_spoc_review --> approved_by_spoc: SPOC approves
  submitted --> rejected: TPO rejects
  under_spoc_review --> rejected: SPOC rejects
  approved_by_spoc --> pending_admin_approval: NOC generated for admin review
  pending_admin_approval --> noc_generated: Admin approves/sends NOC
```

The application schema stores the sender (`updateRequiredBy`) and the reviewer-selected `updateRequiredFields`. The allowed correction fields are start date, end date, work locations, contact person (`organisationsEmployye`), designation, internship mode, and internship type. Resubmission validates and updates only those fields. A SPOC-originated return routes back to SPOC; a TPO-originated return routes back to TPO.

If a student selects **Others** during application, the submit API validates organisation name, website, email, and location, resolves a same-name existing organisation where present, otherwise creates an organisation document, then links the new application to that document.

### Workflow and notification events

```mermaid
flowchart TD
  Submit[Student submits application] --> TPOReview[TPO reviews]
  TPOReview -->|Approve| SPOCQueue[Application visible to SPOC]
  TPOReview -->|Send back| TPOCorrection[Student corrects requested fields]
  TPOCorrection -->|Resubmit| TPOReview
  TPOReview -->|Reject| Closed[Rejected]
  SPOCQueue --> SPOCReview[SPOC reviews]
  SPOCReview -->|Send back| SPOCCorrection[Student corrects requested fields]
  SPOCCorrection -->|Direct resubmit| SPOCReview
  SPOCReview -->|Approve| NOCGeneration[Generate NOC]
  NOCGeneration --> AdminReview[Admin NOC approval/dispatch]
  SPOCReview -->|Reject| Closed
```

Application and NOC services publish role-targeted notifications alongside workflow actions. Notification persistence is a side effect; the publisher catches notification errors so they do not fail the associated application action. The notification API reads and updates each recipient's own records.

## Notifications

`Server/services/notification/notification.service.js` is the shared event writer and recipient-scoped read service. `Notification` records include recipient and role, related application when present, actor, category, event type, title/message, metadata, read status, and timestamps. Supported recipient roles are student, TPO, and SPOC.

- Student notification routes: `/api/v1/student/notifications`
- TPO notification routes: `/api/v1/tpo/notifications`
- SPOC notification routes: `/api/v1/spoc/notifications`

Each role's notification API limits reads/updates to the authenticated recipient and role. SPOC notification links use the related application reference; NOC event links go to the SPOC NOC page. The frontend polls notification queries every 30 seconds where the role navbar/page subscribes to them.

## Dashboard chart data

Dashboard charts use service-generated aggregates or fetched application records, then render through role-specific React components:

```mermaid
flowchart LR
  Mongo[(MongoDB)] --> Service[Dashboard / analytics service]
  Service --> Endpoint[Authenticated API endpoint]
  Endpoint --> Query[TanStack Query]
  Query --> RolePage[Role page]
  RolePage --> Visualization[Chart component]
```

| Dashboard/page | Visualizations in the current client |
|---|---|
| TPO dashboard | Monthly application trend; application status distribution |
| TPO statistics | Status distribution; applications over time; top organisations by progress; NOC coverage; applications by semester; internship mode and type |
| SPOC dashboard | Application status distribution; monthly applications; placement progress bars |
| Admin dashboard | Monthly applications and selections; department overview/progress visuals |
| Admin analytics | Application trend; application status; department distribution; drive performance |

The TPO statistics page derives chart series from its filtered application set. Dashboard and analytics services define the aggregation and filtering details. The Admin internship-drive editor itself currently uses client-side sample data and is not a persisted data source.

## Data model

The Mongoose schemas in `Server/models` are authoritative. Principal collections:

| Model | Main purpose and relations |
|---|---|
| `Student` | Student profile and credentials; referenced by applications and documents |
| `TPO` | Department TPO profile and credentials |
| `SPOC` | SPOC profile, department, and credentials |
| `Admin` | Administrative account |
| `Organisation` | Organisation name, website, location, and contact email |
| `StudentApplication` | Student/organisation relationship, internship details, status, review state, and NOC reference |
| `ApplicationReview` | Review history records for an application |
| `Notification` | Recipient-specific event and read state |
| `StudentDocument` | Student signature and resume file metadata |
| `NOC` | NOC details, storage reference, status, and revision history |
| `NOCCounter` | Counter used for NOC references |
| `InternshipExperience` | Submitted internship experience and uploaded letter |
| `RefreshSession` | Hashed refresh-token/session family and revocation data |
| `AuthOTP`, `PasswordReset` | OTP challenges and password reset state |

Application statuses include `submitted`, `under_tpo_review`, `update_required`, `approved_by_tpo`, `under_spoc_review`, `approved_by_spoc`, `pending_admin_approval`, `rejected`, `withdrawn`, and `noc_generated`. See `studentApplication.models.js` for the current enum and fields.

## External integrations

- **Cloudinary:** signatures and student documents; credentials are configured in the server environment.
- **Google Drive:** generated NOC PDF storage, organized by year and department.
- **Nodemailer/SMTP:** login OTP and application/NOC email flows where configured.
- **PDFKit:** NOC PDF generation.
- **Sharp:** image processing for signatures.

There is no Redis dependency in the package manifests; refresh sessions are stored in MongoDB. No Docker or Compose files are present in this repository.

## Source map

```text
Client/src/{Pages,Components,Layout,Services,Store,Hooks,Animations}
Server/{app.js,index.js,config,middlewares,models,routes,services,template,utils}
docs/{index.md,prd.md,architecture.md,deployment.md}
```

For exact routes, see [Product and API reference](prd.md). For local setup, see [Deployment and setup](deployment.md).
