import { Router } from "express";
import multer from "multer";
import { authenticateUser } from "../middlewares/auth.middleware.js";
import { requireRole } from "../middlewares/role.middleware.js";
import { APIRES } from "../utils/helper.utils.js";
import {
  getPendingExperiences,
  submitInternshipExperience,
} from "../services/students/internshipExperience.service.js";

const internshipExperienceRoutes = Router();
const MAX_FILE_SIZE = 5 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),

  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 2,
    fields: 4,
    parts: 6,
    fieldSize: 16000,
  },

  fileFilter: (req, file, callback) => {
    if (file.mimetype !== "application/pdf") {
      return callback(new Error("Only PDF files are accepted"));
    }

    callback(null, true);
  },
}).fields([
  { name: "experienceLetter", maxCount: 1 },
  { name: "interviewCertificate", maxCount: 1 },
]);

const uploadExperienceFiles = (req, res, next) => {
  upload(req, res, (error) => {
    if (!error) {
      return next();
    }

    const isFileSizeError = error.code === "LIMIT_FILE_SIZE";

    const statusCode = isFileSizeError ? 413 : 400;

    const message = isFileSizeError
      ? "Experience letter must not exceed 5 MB"
      : "Invalid experience certificate upload";

    return res
      .status(statusCode)
      .json(new APIRES(statusCode, null, message, false));
  });
};

internshipExperienceRoutes
  .use(authenticateUser, requireRole("student"))
  .get("/pending", getPendingExperiences)
  .post("/:applicationId", uploadExperienceFiles, submitInternshipExperience);

export { internshipExperienceRoutes };
