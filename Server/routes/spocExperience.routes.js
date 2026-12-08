import { Router } from "express";
import { authenticateUser } from "../middlewares/auth.middleware.js";
import { requireRole } from "../middlewares/role.middleware.js";
import {
  getSpocExperienceCertificatesController,
  getSpocExperienceCertificatePdfController,
  getSpocInterviewCertificatePdfController,
} from "../services/spoc/internshipExperience.controller.js";

const spocExperienceRoutes = Router();

spocExperienceRoutes.use(authenticateUser, requireRole("spoc"))
  .get("/", getSpocExperienceCertificatesController)
  .get("/:certificateId/interview-pdf", getSpocInterviewCertificatePdfController)
  .get("/:certificateId/pdf", getSpocExperienceCertificatePdfController);

export { spocExperienceRoutes };
