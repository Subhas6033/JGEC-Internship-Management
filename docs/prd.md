# Product and API Reference

This document describes the current product behavior and API surface visible in the repository. Route definitions under `Server/routes/`, API mounts in `Server/app.js`, Mongoose schemas, and client routes are the implementation sources of truth. This is a current-state reference, not a promise of features beyond the code.

## Product summary

The portal supports internship applications from student submission through TPO and SPOC review, NOC generation, and administrative NOC handling. It has separate role experiences for Students, TPOs, SPOCs, and Admins.

## Roles and capabilities

| Role | Current capabilities |
|---|---|
| Student | Register/login and OTP verification; create and track applications; update and resubmit returned applications; upload signature/resume and internship experience letter; view NOCs, documents, notifications, dashboard, profile, and settings. |
| TPO | Review department applications; accept, reject, or request updates; manage organisation records through the current organisation UI; see dashboard, statistics, notifications, profile, and settings. |
| SPOC | Review TPO-forwarded applications; accept, reject, or request updates; generate or regenerate and view NOCs; view experience certificates; dashboard, notifications, profile, and settings. |
| Admin | View dashboard/analytics; manage students, staff and departments; process pending NOCs and NOC documents. The internship-drive page currently uses client-side sample state and has no persistence API. |

## Application lifecycle

```mermaid
flowchart TD
  Student[Student] -->|Choose existing organisation| Application[Submit internship application]
  Student -->|Choose Others: enter name, website, email, location| OrganisationCheck{Same organisation name exists?}
  OrganisationCheck -->|Yes| ExistingOrg[Reuse organisation document]
  OrganisationCheck -->|No| NewOrg[Create organisation document]
  ExistingOrg --> Application
  NewOrg --> Application
  Application --> TPO[TPO review]
  TPO -->|Approve| SPOC[SPOC review queue]
  TPO -->|Reject| Rejected[Rejected]
  TPO -->|Send back with reason and selected fields| StudentFix[Student updates selected fields]
  StudentFix -->|Resubmit| TPO
  SPOC -->|Approve| NOC[NOC generated]
  SPOC -->|Reject| Rejected
  SPOC -->|Send back with reason and selected fields| StudentFix2[Student updates selected fields]
  StudentFix2 -->|Resubmit directly to SPOC| SPOC
  NOC --> Admin[Admin NOC review and dispatch]
```

1. A student selects a portal organisation, or chooses **Others** and provides organisation name, website, email, and location. The new-organisation values are validated by the server; a matching existing organisation name is reused, otherwise a new `Organisation` document is created.
2. The student submits semester, contact person, internship role, date range, work locations, mode, type, and optional description. The application starts with status `submitted`.
3. TPO reviews the application. TPO can approve, reject, or send it back for correction. TPO-approved applications keep the `approved_by_tpo` status while appearing in the SPOC review queue.
4. SPOC reviews applications forwarded from TPO. SPOC can approve, reject, or send an application back for correction.
5. A SPOC-approved application can proceed to NOC generation. Admin routes provide pending NOC review, approval, and document access.

### Send-back and resubmission

For send-back, the reviewer enters a reason and selects one or more editable fields. Allowed fields are:

- Start date (`tentativeStartDate`)
- End date (`tentativeEndDate`)
- Work locations (`tentativeWorkLocations`)
- “Apply to” contact person (`organisationsEmployye`)
- Internship role (`designation`)
- Mode of internship (`modeOfInternship`)
- Internship type (`internshipType`)

The backend stores the sender and selected fields on the application. Student resubmission validates and updates only these selected fields. A TPO-originated send-back returns to the TPO queue; a SPOC-originated send-back returns directly to SPOC review. The initial application endpoint does not serve as a bypass for a returned application; the dedicated resubmit route handles that operation.

### Application statuses

The schema enum currently includes:

`draft`, `submitted`, `under_tpo_review`, `update_required`, `approved_by_tpo`, `under_spoc_review`, `approved_by_spoc`, `pending_admin_approval`, `rejected`, `withdrawn`, and `noc_generated`.

The status actually written can depend on the review operation. For example, an SPOC-originated resubmission becomes `under_spoc_review`; a TPO-originated resubmission becomes `submitted`.

### Send-back sequence

```mermaid
sequenceDiagram
  participant Reviewer as TPO or SPOC
  participant API as Application API
  participant DB as MongoDB
  participant Student
  Reviewer->>API: Send back: reason + requestedFields
  API->>DB: Store update_required, sender, and field keys
  API-->>Student: Create update-required notification
  Student->>API: PATCH /applications/:applicationId/resubmit
  API->>DB: Validate ownership/status/fields and apply requested values
  alt Sender was SPOC
    API->>DB: Set status to under_spoc_review
    API-->>Reviewer: SPOC review notification
  else Sender was TPO
    API->>DB: Set status to submitted
    API-->>Reviewer: TPO review notification
  end
```

## Notifications

Notifications are MongoDB records with recipient role, category, event type, title, message, metadata, status, timestamp, optional actor, and optional application reference. Read state is per recipient. The client displays recent notifications and role-specific unread counts.

Current event catalogue:

| Event | Audience | Meaning |
|---|---|---|
| `application_submitted` | TPO | Student submitted an application |
| `application_forwarded` | SPOC | TPO approved/forwarded an application |
| `application_resubmitted_to_spoc` | SPOC | Student resubmitted a SPOC-returned application |
| `tpo_accepted`, `tpo_rejected`, `tpo_update_required` | Student | TPO decision |
| `spoc_accepted`, `spoc_rejected`, `spoc_update_required` | Student | SPOC decision |
| `noc_generated` | Student | NOC generated |
| `noc_batch_generated` | SPOC | Batch NOC generation event |
| `spoc_approved_notice`, `spoc_rejected_notice`, `spoc_update_required_notice` | TPO | SPOC decision notice |
| `noc_generated_notice` | TPO | NOC generation notice |

The SPOC page links application-associated events to application details and NOC events to the SPOC NOC area. Notification queries refresh periodically while subscribed.

## NOC and document workflows

- SPOCs can generate NOCs for eligible applications, generate in bulk, and regenerate according to the service workflow.
- NOC PDFs are built with PDFKit and stored using the configured Google Drive integration. NOC data stores a file reference and revision information.
- Admin NOC routes support pending lists, statistics, detail, individual/bulk approval, and document retrieval.
- Students can retrieve their own documents and NOC PDFs through student-protected endpoints.
- Signature and resume uploads use the document upload service. Experience letter upload accepts PDF only and has its own 5 MB cap.

## Client routes

Role pages are protected by the client router/layouts. Representative routes include:

| Role | Route examples |
|---|---|
| Student | `/students/dashboard`, `/students/applications`, `/students/applications/new`, `/students/documents`, `/students/notifications` |
| TPO | `/depttpo/dashboard`, `/depttpo/applications`, `/depttpo/notifications`, `/depttpo/stats` |
| SPOC | `/spoc/dashboard`, `/spoc/applications`, `/spoc/nocs`, `/spoc/experience-certificates`, `/spoc/notifications`, `/spoc/profile` |
| Admin | `/admin/dashboard`, `/admin/students`, `/admin/org`, `/admin/internship-drives`, `/admin/nocs`, `/admin/analytics` |

See route declarations in `Client/src/main.jsx` for the complete UI route list.

## Dashboard charts

Charts below describe current dashboard and statistics components. They display data returned by their dashboard/statistics APIs or computed from the fetched application list; they do not create or alter application records.

| Role and page | Chart | Data shown |
|---|---|---|
| TPO dashboard | Application trend | Monthly application counts |
| TPO dashboard | Application status | Application counts grouped by status |
| TPO statistics | Status distribution | Current status shares |
| TPO statistics | Applications over time | Monthly submissions, latest 12 months |
| TPO statistics | Top organisations | Application progress by organisation |
| TPO statistics | NOC coverage | Applications with a generated NOC |
| TPO statistics | By semester | Application count per semester |
| TPO statistics | Internship mode and type | Application counts by mode and internship type |
| SPOC dashboard | Application status | Application status distribution |
| SPOC dashboard | Monthly applications | Application counts by month |
| Admin dashboard | Internship overview | Monthly applications and student selections |
| Admin analytics | Application trend | Application trend over time |
| Admin analytics | Application status | Status distribution |
| Admin analytics | Department distribution | Applications grouped by department |
| Admin analytics | Drive performance | Drive-level application/performance metrics from the analytics API |

The TPO statistics page applies its selected filters to its KPIs and chart data. The Admin analytics page also provides filters; consult its UI/service code for the current filter set and aggregation details.

```mermaid
flowchart LR
  DB[(MongoDB)] --> Aggregation[Dashboard or analytics service]
  Aggregation --> API[Role-protected API]
  API --> Query[TanStack Query hook]
  Query --> Dashboard[Role dashboard]
  Dashboard --> Charts[Chart components]
  Filters[Page filters] --> ChartData[Filtered chart data]
  Query --> ChartData
  ChartData --> Charts
```

## API conventions

All API paths below are relative to `/api/v1`. Protected routes require a valid access token and the specified role. Request/response bodies are JSON unless a route accepts multipart uploads. Application review routes are mounted from both TPO and SPOC routers under `/applications`.

### Authentication: `/auth`

| Method | Endpoint | Access |
|---|---|---|
| POST | `/students/register`, `/tpo/register`, `/spoc/register`, `/admin/register` | Public registration; staff registration has configured key checks |
| POST | `/students/login`, `/tpo/login`, `/spoc/login`, `/admin/login` | Public login; OTP challenge required by flow |
| POST | `/{students\|tpo\|spoc\|admin}/otp/verify` | Public OTP verification |
| POST | `/{students\|tpo\|spoc\|admin}/otp/resend` | Public OTP resend |
| GET | `/me` | Authenticated |
| POST | `/refresh-token`, `/logout` | Refresh cookie/session |
| POST | `/forgot-password`, `/verify-reset-token`, `/reset-password` | Public password-reset flow |

Student registration accepts multipart signature data. Auth uploads have a 100 KB file cap and accept JPG/JPEG/PNG/WebP.

### Student applications and dashboards

| Method | Endpoint | Role |
|---|---|---|
| POST | `/application/students/apply` | Student |
| GET | `/application/students/getapplications` | Student |
| GET | `/dashboard/students` | Student |
| GET | `/dashboard/spoc` | SPOC |
| GET | `/tpo/dashboard/` | TPO |
| GET | `/admin/dashboard` | Admin |

The student application body includes `semester`, `organisation`, `organisationsEmployye`, `designation`, `tentativeStartDate`, `tentativeEndDate`, `tentativeWorkLocations`, `modeOfInternship`, `internshipType`, and optional `description`. For a new organisation, send `organisation: "others"` with `newOrganisation` containing `organisationName`, `organisationSite`, `organisationMail`, and `organisationLocation`.

### TPO applications: `/applications`

All routes require authentication and the TPO role.

| Method | Endpoint |
|---|---|
| GET | `/tpo` |
| GET | `/tpo/:applicationId` |
| POST | `/tpo/:applicationId/accept` |
| POST | `/tpo/:applicationId/send-back` |
| PATCH | `/:applicationId/tpo-review` |

Send-back request includes a `reason` and `requestedFields` array containing one or more allowed application field keys.

### SPOC applications: `/applications`

All SPOC routes require authentication and the SPOC role, except resubmission which requires the student role.

| Method | Endpoint | Access |
|---|---|---|
| GET | `/spoc` | SPOC |
| GET | `/spoc/nocs` | SPOC |
| GET | `/spoc/organisation/:organisationId` | SPOC |
| GET | `/spoc/:applicationId` | SPOC |
| PATCH | `/spoc/:applicationId/review` | SPOC |
| POST | `/spoc/:applicationId/accept` | SPOC |
| POST | `/spoc/:applicationId/send-back` | SPOC |
| POST | `/spoc/:applicationId/noc` | SPOC |
| POST | `/spoc/:applicationId/noc/regenerate` | SPOC |
| GET | `/spoc/:applicationId/reviews`, `/spoc/:applicationId/noc`, `/spoc/:applicationId/noc/pdf` | SPOC |
| POST | `/spoc/noc/bulk` | SPOC |
| PATCH | `/:applicationId/resubmit` | Student |

### Notifications

| Method | Endpoint | Role |
|---|---|---|
| GET | `/student/notifications` | Student |
| GET | `/student/notifications/unread-count` | Student |
| PATCH | `/student/notifications/:notificationId/read`, `/student/notifications/read-all` | Student |
| DELETE | `/student/notifications/:notificationId` | Student |
| GET | `/tpo/notifications` | TPO |
| PATCH | `/tpo/notifications/:notificationId/read`, `/tpo/notifications/read-all` | TPO |
| GET | `/spoc/notifications` | SPOC |
| PATCH | `/spoc/notifications/:notificationId/read`, `/spoc/notifications/read-all` | SPOC |

### Documents and experience

| Method | Endpoint | Role |
|---|---|---|
| GET | `/student/documents` | Student |
| PUT | `/student/documents/signature`, `/student/documents/resume` | Student; multipart |
| GET | `/student/documents/noc`, `/student/documents/noc/pdf` | Student |
| GET | `/student/internship-experience/pending` | Student |
| POST | `/student/internship-experience/:applicationId` | Student; PDF multipart field `experienceLetter` |
| GET | `/spoc/experience-certificates` | SPOC |
| GET | `/spoc/experience-certificates/:certificateId/pdf` | SPOC |

### Organisations, profile, and administration

| Method | Endpoint | Role in route definition |
|---|---|---|
| GET | `/organisation`, `/organisation/:organisationId` | No authentication middleware in the current organisation router |
| POST | `/organisation`, PUT/DELETE | No authentication middleware in the current organisation router |
| PATCH | `/update/profile`, `/update/profile/signature` | TPO, SPOC, Admin |
| GET/PATCH | `/spoc/profile`; PATCH `/spoc/profile/password`; PUT `/spoc/profile/signature` | SPOC |
| GET | `/admin/student-management` | Admin |
| PATCH/DELETE | `/admin/student-management/:studentId` | Admin |
| GET/POST | `/admin/staff-management` | Admin |
| GET/PUT/PATCH | `/admin/staff-management/:id` and `/admin/staff-management/:id/status` | Admin |
| GET | `/admin/department-management` | Admin |
| GET | `/admin/analytics` | Admin |
| GET | `/admin/noc-management/pending`, `/stats`, `/:applicationId` | Admin |
| POST | `/admin/noc-management/:applicationId/approve`, `/bulk-approve` | Admin |
| GET | `/admin/noc-management/:applicationId/document` | Admin |

The organisation routes are currently mounted without authentication/role middleware. Treat that as the implementation state when reviewing access to organisation creation, update, or deletion.

## Persistence model overview

See `Server/models/` for exact field definitions and validation. Core entities include `Student`, `TPO`, `SPOC`, `Admin`, `Organisation`, `StudentApplication`, `ApplicationReview`, `Notification`, `StudentDocument`, `InternshipExperience`, `NOC`, `NOCCounter`, `RefreshSession`, `AuthOTP`, and `PasswordReset`.

## Security and privacy notes

- Protected APIs use `authenticateUser` and role middleware; do not rely on hidden links or client routing for authorization.
- Access tokens are signed using `ACCESS_TOKEN_SECRET`. Refresh token values are not stored in plaintext in session documents.
- Production refresh cookies are HttpOnly, Secure, and SameSite strict according to `cookieConfig.config.js`.
- Request bodies are limited to 100 KB globally; upload routes apply file size/type rules.
- Never expose environment values, password hashes, access/refresh tokens, OAuth credentials, or SMTP secrets in logs or issue reports.
- This document records implementation, not a security certification; review routes and role checks when behavior changes.

## Tests and implementation notes

Repository tests include root Jest unit, integration, regression, smoke, and mail tests, plus a Playwright auth E2E spec under `Client/tests/e2e`. Root npm scripts define Jest commands. Client defines `dev`, `build`, `lint`, and `preview`; it has no Playwright `test` script.

## Source references

- API mount table: `Server/app.js`
- Browser routes: `Client/src/main.jsx`
- Notification event catalogue: `Server/config/notification.config.js`
- Application field and status constraints: `Server/models/studentApplication.models.js`
- Environment setup: [deployment.md](deployment.md)
- System boundaries and flows: [architecture.md](architecture.md)
