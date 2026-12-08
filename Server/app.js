import path from "path";
import { fileURLToPath } from "url";
import express, { json, urlencoded } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { errorMiddleware } from "./middlewares/error.middleware.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const CORS_ORIGIN = process.env.CORS_ORIGIN;
if (!CORS_ORIGIN) throw new Error(`Please provide the CORS Value....`);

// Basic app middelwares setup
app.use(cors({ origin: CORS_ORIGIN, credentials: true }));
app.use(json({ limit: "100kb" }));
app.use(urlencoded({ limit: "100kb", extended: true }));
app.use(cookieParser());
// Server static assests from the server
app.use("/public", express.static(path.join(__dirname, "public")));
app.disable("x-powered-by");
app.use(helmet());

// Routes
import { authRoutes } from "./routes/auth.routes.js";
import { studentApplicationRoutes } from "./routes/studentApplication.routes.js";
import { organisationRoutes } from "./routes/organisation.routes.js";
import { studentDashboardRoutes } from "./routes/studentDashboard.routes.js";
import { studentDocumentRoutes } from "./routes/studentDocuments.routes.js";
import { studentNotificationRoutes } from "./routes/studentNotifications.routes.js";
import { internshipExperienceRoutes } from "./routes/internshipExperience.routes.js";
import { tpoDashboardRoutes } from "./routes/depttpoDashboard.routes.js";
import { tpoApplicationRoutes } from "./routes/tpoApplication.routes.js";
import { spocApplicationRoutes } from "./routes/spocApplication.routes.js";
import { tpoNotificationsRoutes } from "./routes/tponotification.routes.js";
import { profileRoutes } from "./routes/profile.routes.js";
import { adminDashboardRoutes } from "./routes/adminDashboard.routes.js";
import { adminStudentManagementRoutes } from "./routes/adminStudents.routes.js";
import { adminStaffManagementRoutes } from "./routes/adminStaff.routes.js";
import { admindDepartmentManagementRoutes } from "./routes/admin.department.routes.js";
import { adminAnalyticsRoutes } from "./routes/admin.analytics.routes.js";
import { adminNocRoutes } from "./routes/admin.noc.routes.js";
import { spocProfileRoutes } from "./routes/spocProfile.routes.js";
import { spocDashboardRoutes } from "./routes/spocDashboard.routes.js";
import { spocExperienceRoutes } from "./routes/spocExperience.routes.js";
import { spocNotificationRoutes } from "./routes/spocNotification.routes.js";

app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/application", studentApplicationRoutes);
app.use("/api/v1/organisation", organisationRoutes);
app.use("/api/v1/dashboard", studentDashboardRoutes);
app.use("/api/v1/student/documents", studentDocumentRoutes);
app.use("/api/v1/student/notifications", studentNotificationRoutes);
app.use("/api/v1/student/internship-experience", internshipExperienceRoutes);
app.use("/api/v1/tpo/dashboard", tpoDashboardRoutes);
app.use("/api/v1/applications", tpoApplicationRoutes);
app.use("/api/v1/applications", spocApplicationRoutes);
app.use("/api/v1/tpo", tpoNotificationsRoutes);
app.use("/api/v1/update/profile", profileRoutes);
app.use("/api/v1/spoc/experience-certificates", spocExperienceRoutes);
app.use("/api/v1/admin", adminDashboardRoutes);
app.use("/api/v1/admin/student-management", adminStudentManagementRoutes);
app.use("/api/v1/admin/staff-management", adminStaffManagementRoutes);
app.use(
  "/api/v1/admin/department-management",
  admindDepartmentManagementRoutes,
);
app.use("/api/v1/admin/analytics", adminAnalyticsRoutes);
app.use("/api/v1/admin/noc-management", adminNocRoutes);
app.use("/api/v1/spoc/profile", spocProfileRoutes);
app.use("/api/v1/spoc", spocNotificationRoutes);
app.use("/api/v1/dashboard", spocDashboardRoutes);

//Centralize err handlers
app.use(errorMiddleware);
export { app };
