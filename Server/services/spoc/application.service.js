import mongoose from "mongoose";
import { StudentApplication } from "../../models/studentApplication.models.js";
import { ApplicationReview } from "../../models/applicationReview.models.js";
import { NOC } from "../../models/noc.models.js";
import { NOCCounter } from "../../models/nocCounter.model.js";
import { Student } from "../../models/students.models.js";
import { SPOC } from "../../models/spoc.models.js";
import { TPO } from "../../models/tpo.models.js";
import { Admin } from "../../models/admin.model.js";
import { APIERR } from "../../utils/helper.utils.js";
import { HTTP_STATUS } from "../../config/httpConfig.config.js";
import { generateNocPdf } from "../../services/noc/noc.service.js";
import { saveNocPdf, deleteNocPdf } from "../../utils/nocStorage.utils.js";
import { publishEvent } from "../notification/notification.service.js";
import {
  NOTIFICATION_ROLES,
  NOTIFICATION_TYPES as T,
} from "../../config/notification.config.js";

// Applications Status
const SPOC_APPROVED_STATUS = "approved_by_spoc";
const PENDING_ADMIN_STATUS = "pending_admin_approval";
const NOC_SENT_STATUS = "noc_generated";

// Helper Functions
const getDepartmentCode = (department) => {
  if (!department) {
    return "GEN";
  }

  const normalized = String(department).trim().toLowerCase();

  const departmentMap = {
    cs: "CSE",
    cse: "CSE",
    "computer science": "CSE",
    "computer science and engineering": "CSE",

    it: "IT",
    "information technology": "IT",

    ece: "ECE",
    "electronics and communication": "ECE",
    "electronics and communication engineering": "ECE",

    ee: "EE",
    "electrical engineering": "EE",
    "electrical engineering": "EE",

    me: "ME",
    "mechanical engineering": "ME",

    ce: "CE",
    civil: "CE",
    "civil engineering": "CE",
  };

  if (departmentMap[normalized]) {
    return departmentMap[normalized];
  }

  return (
    normalized
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "")
      .slice(0, 10) || "GEN"
  );
};

// Validate MongoDB ObjectId
const validateObjectId = (value, message = "Invalid ID") => {
  if (!value || !mongoose.Types.ObjectId.isValid(value)) {
    throw new APIERR(HTTP_STATUS.BAD_REQUEST, message);
  }
};

// Supports ObjectId, populated document and string
const idOf = (value) =>
  (value && typeof value === "object" && value._id ? value._id : value) || null;

// Check ObjectId validity
const isValidId = (value) =>
  Boolean(value) && mongoose.Types.ObjectId.isValid(String(value));

// Return first available value
const firstValue = (...values) =>
  values.find((value) => value !== undefined && value !== null && value !== "");

// Build NOC filename
const buildNocFileName = (referenceNumber) =>
  `NOC-${String(referenceNumber).replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf`;

// Student name helper
const studentNameOf = (student) => firstValue(student?.fullName, student?.name);

// Organisation name helper
const organisationNameOf = (application) =>
  firstValue(
    application?.organisation?.organisationName,
    application?.organisation?.name,
  );

// Fetch Head of Training & Placement Cell
const getHeadAdmin = async () => {
  const admin = await Admin.findOne({
    isActive: true,
  })
    .sort({
      createdAt: 1,
    })
    .lean();

  if (!admin) {
    throw new APIERR(
      HTTP_STATUS.NOT_FOUND,
      "Active Head of Training and Placement Cell not found",
    );
  }

  return admin;
};

// Validate generated PDF buffer
const validatePdfBuffer = (pdfBuffer) => {
  if (!Buffer.isBuffer(pdfBuffer) || pdfBuffer.length === 0) {
    throw new APIERR(
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      "Failed to generate NOC PDF",
    );
  }

  if (pdfBuffer.subarray(0, 5).toString() !== "%PDF-") {
    throw new APIERR(
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      "Generated NOC file is not a valid PDF",
    );
  }
};

// Validate Google Drive storage response
const validateSavedFile = (savedFile) => {
  if (
    !savedFile ||
    savedFile.storageProvider !== "google_drive" ||
    !savedFile.driveFileId
  ) {
    throw new APIERR(
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      "Failed to store NOC PDF in Google Drive",
    );
  }
};

// Delete Google Drive files only when not referenced
const cleanupOrphanDriveFiles = async (driveFileIds) => {
  for (const driveFileId of driveFileIds) {
    if (!driveFileId) {
      continue;
    }

    try {
      const referencedNoc = await NOC.exists({
        driveFileId,
      });

      if (!referencedNoc) {
        await deleteNocPdf(driveFileId);
      }
    } catch (error) {
      console.error(
        "Failed to clean up orphan Google Drive PDF:",
        driveFileId,
        error.message,
      );
    }
  }
};

// Notification Configurations
const REVIEW_EVENTS = {
  [NOTIFICATION_ROLES.TPO]: {
    approve: T.TPO_ACCEPTED,
    reject: T.TPO_REJECTED,
    send_back: T.TPO_UPDATE_REQUIRED,
  },

  [NOTIFICATION_ROLES.SPOC]: {
    approve: T.SPOC_ACCEPTED,
    reject: T.SPOC_REJECTED,
    send_back: T.SPOC_UPDATE_REQUIRED,
  },
};

const SPOC_NOTICE_EVENTS = {
  approve: T.SPOC_APPROVED_NOTICE,
  reject: T.SPOC_REJECTED_NOTICE,
  send_back: T.SPOC_UPDATE_REQUIRED_NOTICE,
};

// Review Notifications
const notifyReviewOutcome = async ({
  application,
  reviewerId,
  role,
  decision,
  reason,
}) => {
  const studentId = idOf(application.student);
  const student = await Student.findById(studentId)
    .select("fullName name department")
    .lean();

  const base = {
    application: application._id,
    actor: {
      id: reviewerId,
      role,
    },
    context: {
      studentName: studentNameOf(student),
      reason: reason?.trim(),
    },
  };

  // Notify student about review decision
  await publishEvent({
    ...base,
    type: REVIEW_EVENTS[role][decision],
    recipientIds: [studentId],
  });

  // Forward application to SPOC after TPO approval
  if (role === NOTIFICATION_ROLES.TPO && decision === "approve") {
    await publishEvent({
      ...base,
      type: T.APPLICATION_FORWARDED,
      department: getDepartmentCode(
        firstValue(student?.department, application.department),
      ),
    });
  }

  // Notify department TPO about SPOC decision
  if (role === NOTIFICATION_ROLES.SPOC) {
    await publishEvent({
      ...base,
      type: SPOC_NOTICE_EVENTS[decision],
      department: student?.department,
    });
  }
};

// Safe notification dispatch
const notifyReviewOutcomeSafely = async (data) => {
  try {
    await notifyReviewOutcome(data);
  } catch (error) {
    console.error("Review notification failed:", error.message);
  }
};

// Resolve the NOC signatories
const resolveSignatories = async ({
  application,
  department,
  spocIds = [],
}) => {
  const departmentCode = getDepartmentCode(department);

  // Resolve department SPOC
  const candidateSpocIds = [
    ...new Set(
      [idOf(application.spocReviewedBy), ...spocIds.map(idOf)]
        .filter(isValidId)
        .map(String),
    ),
  ];

  let spoc = null;

  for (const id of candidateSpocIds) {
    const found = await SPOC.findById(id).lean();

    if (!found) {
      continue;
    }

    if (getDepartmentCode(found.department) === departmentCode) {
      spoc = found;
      break;
    }
  }

  // Fallback to active SPOC of same department
  if (!spoc) {
    spoc = await SPOC.findOne({
      department: departmentCode,
      isActive: true,
    })
      .sort({
        createdAt: 1,
      })
      .lean();
  }

  // Resolve department TPO
  let tpo = null;
  const tpoId = idOf(application.tpoReviewedBy);
  if (isValidId(tpoId)) {
    const found = await TPO.findById(String(tpoId)).lean();
    if (found && getDepartmentCode(found.department) === departmentCode) {
      tpo = found;
    }
  }

  // Fallback to active TPO of same department
  if (!tpo) {
    tpo = await TPO.findOne({
      department: departmentCode,
      isActive: true,
    })
      .sort({
        createdAt: 1,
      })
      .lean();
  }

  // Never use another department's signatory
  if (!spoc) {
    throw new APIERR(
      HTTP_STATUS.NOT_FOUND,
      `SPOC not found for department ${departmentCode}`,
    );
  }

  if (!tpo) {
    throw new APIERR(
      HTTP_STATUS.NOT_FOUND,
      `TPO not found for department ${departmentCode}`,
    );
  }

  if (!spoc.signature) {
    throw new APIERR(HTTP_STATUS.BAD_REQUEST, "SPOC signature not found");
  }

  if (!tpo.signature) {
    throw new APIERR(HTTP_STATUS.BAD_REQUEST, "TPO signature not found");
  }

  if (!spoc.email?.trim()) {
    throw new APIERR(HTTP_STATUS.BAD_REQUEST, "SPOC email not found");
  }

  if (!tpo.email?.trim()) {
    throw new APIERR(HTTP_STATUS.BAD_REQUEST, "TPO email not found");
  }

  return {
    spoc,
    tpo,
  };
};

// Single NOC PDF generations
const buildNocPdfBuffer = async ({
  application,
  student,
  referenceNumber,
  generatedAt,
  academicYear,
  department,
  spocIds = [],
  admin,
}) => {
  const applicationData =
    typeof application.toObject === "function"
      ? application.toObject()
      : { ...application };

  const studentData =
    typeof student.toObject === "function" ? student.toObject() : student;

  applicationData.student = studentData;

  const { spoc, tpo } = await resolveSignatories({
    application: applicationData,
    department,
    spocIds,
  });

  const pdfBuffer = await generateNocPdf({
    noc: {
      referenceNumber,
      generatedAt,
      academicYear,
      department,
      student: studentData,
      organisation: applicationData.organisation,
    },
    application: applicationData,
    spoc,
    tpo,
    admin,
  });
  validatePdfBuffer(pdfBuffer);
  return pdfBuffer;
};

// Bulk NOC PDF Generation
const buildBulkNocPdfBuffer = async ({
  items,
  referenceNumber,
  generatedAt,
  academicYear,
  department,
  spocIds = [],
  admin,
}) => {
  if (!Array.isArray(items) || !items.length) {
    throw new APIERR(
      HTTP_STATUS.BAD_REQUEST,
      "No applications available for bulk NOC",
    );
  }

  const applicationsData = items.map(({ application, student }) => {
    const applicationData =
      typeof application.toObject === "function"
        ? application.toObject()
        : { ...application };

    applicationData.student = student;
    return applicationData;
  });
  const students = applicationsData.map((application) => application.student);
  const primary = applicationsData[0];
  primary.students = students;
  const { spoc, tpo } = await resolveSignatories({
    application: primary,
    department,
    spocIds: [
      ...spocIds,
      ...applicationsData.map((application) => application.spocReviewedBy),
    ],
  });

  const pdfBuffer = await generateNocPdf({
    noc: {
      referenceNumber,
      generatedAt,
      academicYear,
      department,
      student: students[0],
      organisation: primary.organisation,
    },
    application: primary,
    spoc,
    tpo,
    admin,
  });
  validatePdfBuffer(pdfBuffer);
  return pdfBuffer;
};

// Create NOC Ref. Number
const createNocReference = async ({ department, session }) => {
  const year = Number(
    new Intl.DateTimeFormat("en", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
    }).format(new Date()),
  );

  const departmentCode = getDepartmentCode(department);
  const counter = await NOCCounter.findOneAndUpdate(
    {
      year,
      department: departmentCode,
    },
    {
      $inc: {
        sequence: 1,
      },
      $setOnInsert: {
        year,
        department: departmentCode,
      },
    },
    {
      new: true,
      upsert: true,
      session,
      setDefaultsOnInsert: true,
    },
  );

  if (!counter) {
    throw new APIERR(
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      "Unable to create NOC reference counter",
    );
  }

  const sequence = String(counter.sequence).padStart(3, "0");
  return `TNP/JGEC/INT/${year}/${departmentCode}/${sequence}`;
};

// Get Single applications
export const getApplication = async (applicationId) => {
  validateObjectId(applicationId, "Invalid application ID");

  const application = await StudentApplication.findById(applicationId)
    .populate("student")
    .populate("organisation")
    .populate("noc");

  if (!application) {
    throw new APIERR(HTTP_STATUS.NOT_FOUND, "Application not found");
  }

  return application;
};

// Get TPO Applications
export const getTpoApplications = async () => {
  return StudentApplication.find({
    status: {
      $in: [
        "submitted",
        "under_tpo_review",
        "update_required",
        "approved_by_tpo",
        "under_spoc_review",
        SPOC_APPROVED_STATUS,
        PENDING_ADMIN_STATUS,
        NOC_SENT_STATUS,
        "rejected",
      ],
    },
  })
    .populate("student")
    .populate("organisation")
    .populate("noc")
    .sort({
      createdAt: -1,
    });
};

// Get SPOC Applications
export const getSpocApplications = async () => {
  return StudentApplication.find({
    status: {
      $in: [
        "approved_by_tpo",
        "under_spoc_review",
        SPOC_APPROVED_STATUS,
        PENDING_ADMIN_STATUS,
        NOC_SENT_STATUS,
        "rejected",
      ],
    },
  })
    .populate("student")
    .populate("organisation")
    .populate("noc")
    .sort({
      createdAt: -1,
    });
};

// Get SPOC applications by Organisations
export const getSpocApplicationsByOrganisation = async (organisationId) => {
  validateObjectId(organisationId, "Invalid organisation ID");

  return StudentApplication.find({
    organisation: organisationId,

    status: {
      $in: [
        "approved_by_tpo",
        "under_spoc_review",
        SPOC_APPROVED_STATUS,
        PENDING_ADMIN_STATUS,
        NOC_SENT_STATUS,
        "rejected",
      ],
    },
  })
    .populate("student")
    .populate("organisation")
    .populate("noc")
    .sort({
      createdAt: -1,
    });
};

// TPO Review
export const reviewByTpo = async ({
  applicationId,
  reviewerId,
  decision,
  reason = "",
}) => {
  validateObjectId(applicationId, "Invalid application ID");
  validateObjectId(reviewerId, "Invalid TPO user ID");
  const normalizedDecision = String(decision || "")
    .trim()
    .toLowerCase();

  const reviewReason = String(reason || "").trim();
  if (!["approve", "reject", "send_back"].includes(normalizedDecision)) {
    throw new APIERR(HTTP_STATUS.BAD_REQUEST, "Invalid TPO decision");
  }
  const application = await StudentApplication.findById(applicationId);
  if (!application) {
    throw new APIERR(HTTP_STATUS.NOT_FOUND, "Application not found");
  }

  if (
    !["submitted", "under_tpo_review", "update_required"].includes(
      application.status,
    )
  ) {
    throw new APIERR(
      HTTP_STATUS.BAD_REQUEST,
      `Application cannot be reviewed from status: ${application.status}`,
    );
  }

  // TPO approval
  if (normalizedDecision === "approve") {
    application.status = "approved_by_tpo";
    application.rejectionReason = "";
    application.rejectedBy = null;
    application.updateRequiredReason = "";
    application.updateRequiredBy = null;
  }

  // TPO rejection
  else if (normalizedDecision === "reject") {
    application.status = "rejected";
    application.rejectionReason = reviewReason;
    application.rejectedBy = "tpo";
    application.updateRequiredReason = "";
    application.updateRequiredBy = null;
  }

  // Send application back for corrections
  else {
    application.status = "update_required";
    application.updateRequiredReason = reviewReason;
    application.updateRequiredBy = "tpo";
    application.rejectionReason = "";
    application.rejectedBy = null;
  }
  application.tpoReviewedBy = reviewerId;
  application.tpoReviewedAt = new Date();
  await application.save();
  await notifyReviewOutcomeSafely({
    application,
    reviewerId,
    role: NOTIFICATION_ROLES.TPO,
    decision: normalizedDecision,
    reason: reviewReason,
  });

  return application;
};

// SPOC Review
export const reviewBySpoc = async ({
  applicationId,
  reviewerId,
  decision,
  reason = "",
}) => {
  validateObjectId(applicationId, "Invalid application ID");
  validateObjectId(reviewerId, "Invalid SPOC user ID");
  const normalizedDecision = String(decision || "")
    .trim()
    .toLowerCase();

  const reviewReason = String(reason || "").trim();

  // Validate decision
  if (!["approve", "reject", "send_back"].includes(normalizedDecision)) {
    throw new APIERR(HTTP_STATUS.BAD_REQUEST, "Invalid SPOC decision");
  }

  // Fetch application
  const application = await StudentApplication.findById(applicationId);

  if (!application) {
    throw new APIERR(HTTP_STATUS.NOT_FOUND, "Application not found");
  }

  // Allow retry if SPOC approved but NOC generation failed
  const isGenerationRetry =
    normalizedDecision === "approve" &&
    application.status === "approved_by_spoc" &&
    String(application.spocReviewedBy) === String(reviewerId);

  // Validate current status
  if (
    !isGenerationRetry &&
    !["approved_by_tpo", "under_spoc_review"].includes(application.status)
  ) {
    throw new APIERR(
      HTTP_STATUS.BAD_REQUEST,
      `Application cannot be reviewed from status: ${application.status}`,
    );
  }

  // ==========================================================
  // SPOC APPROVAL
  // ==========================================================

  if (normalizedDecision === "approve") {
    if (!isGenerationRetry) {
      application.status = "approved_by_spoc";

      application.rejectionReason = "";
      application.rejectedBy = null;

      application.updateRequiredReason = "";
      application.updateRequiredBy = null;

      application.spocReviewedBy = reviewerId;
      application.spocReviewedAt = new Date();

      // Save SPOC approval first
      await application.save();

      // Send SPOC approval notification
      await notifyReviewOutcomeSafely({
        application,
        reviewerId,
        role: NOTIFICATION_ROLES.SPOC,
        decision: normalizedDecision,
        reason: reviewReason,
      });
    }

    // Generate NOC automatically after SPOC approval
    let noc;

    try {
      noc = await generateNoc({
        applicationId: application._id,
        generatedBy: reviewerId,
      });
    } catch (error) {
      console.error(
        `NOC generation failed for application ${applicationId}:`,
        error,
      );

      // The application remains approved_by_spoc
      // if the generation transaction fails.
      // SPOC can retry generation.
      throw error;
    }

    // Fetch updated application after NOC generation
    const updatedApplication = await StudentApplication.findById(applicationId)
      .populate("student")
      .populate("organisation")
      .populate("noc");

    console.info(`NOC ${noc.referenceNumber} generated and forwarded to Admin`);

    // No NOC email is sent here.
    // Admin approval is required.

    return updatedApplication;
  }

  // ==========================================================
  // SPOC REJECTION
  // ==========================================================

  if (normalizedDecision === "reject") {
    application.status = "rejected";

    application.rejectionReason = reviewReason;
    application.rejectedBy = "spoc";

    application.updateRequiredReason = "";
    application.updateRequiredBy = null;
  }

  // ==========================================================
  // SEND BACK FOR CORRECTIONS
  // ==========================================================
  else {
    application.status = "update_required";

    application.updateRequiredReason = reviewReason;
    application.updateRequiredBy = "spoc";

    application.rejectionReason = "";
    application.rejectedBy = null;
  }

  // Store reviewer details
  application.spocReviewedBy = reviewerId;
  application.spocReviewedAt = new Date();

  await application.save();

  // Send review notification
  await notifyReviewOutcomeSafely({
    application,
    reviewerId,
    role: NOTIFICATION_ROLES.SPOC,
    decision: normalizedDecision,
    reason: reviewReason,
  });

  return application;
};

// Resubmit applications
export const resubmitApplication = async ({ applicationId, studentId }) => {
  validateObjectId(applicationId, "Invalid application ID");
  validateObjectId(studentId, "Invalid student ID");

  const application = await StudentApplication.findOne({
    _id: applicationId,
    student: studentId,
  });

  if (!application) {
    throw new APIERR(HTTP_STATUS.NOT_FOUND, "Application not found");
  }

  if (application.status !== "update_required") {
    throw new APIERR(
      HTTP_STATUS.BAD_REQUEST,
      "Only applications requiring updates can be resubmitted",
    );
  }

  application.status = "submitted";
  application.updateRequiredReason = "";
  application.updateRequiredBy = null;
  application.rejectionReason = "";
  application.rejectedBy = null;
  application.tpoReviewedBy = null;
  application.tpoReviewedAt = null;
  application.spocReviewedBy = null;
  application.spocReviewedAt = null;
  await application.save();

  const student = await Student.findById(studentId)
    .select("fullName name department")
    .lean();

  try {
    await publishEvent({
      type: T.APPLICATION_SUBMITTED,
      application: application._id,
      actor: {
        id: studentId,
        role: NOTIFICATION_ROLES.STUDENT,
      },
      department: student?.department,
      context: {
        studentName: studentNameOf(student),
      },
    });
  } catch (error) {
    console.error(
      "Application resubmission notification failed:",
      error.message,
    );
  }

  return application;
};

// Generate Single NOC
export const generateNoc = async ({ applicationId, generatedBy }) => {
  validateObjectId(applicationId, "Invalid application ID");
  validateObjectId(generatedBy, "Invalid SPOC user ID");
  const adminUser = await getHeadAdmin();
  const session = await mongoose.startSession();
  const savedDriveFileIds = new Set();
  let generatedNoc = null;

  try {
    await session.withTransaction(async () => {
      generatedNoc = null;

      // Fetch application
      const application = await StudentApplication.findById(applicationId)
        .populate("student")
        .populate("organisation")
        .session(session);

      if (!application) {
        throw new APIERR(HTTP_STATUS.NOT_FOUND, "Application not found");
      }

      // Check if NOC already exists
      const existingNoc = await NOC.findOne({
        application: application._id,
      }).session(session);

      // Reuse existing NOC instead of creating duplicate
      if (existingNoc) {
        if (existingNoc.status === "revoked") {
          throw new APIERR(HTTP_STATUS.BAD_REQUEST, "NOC has been revoked");
        }

        if (
          String(existingNoc.student) !== String(idOf(application.student)) ||
          String(existingNoc.organisation) !==
            String(idOf(application.organisation))
        ) {
          throw new APIERR(409, "Existing NOC does not match the application");
        }

        if (
          [SPOC_APPROVED_STATUS, PENDING_ADMIN_STATUS].includes(
            application.status,
          )
        ) {
          // Repair missing application reference
          await StudentApplication.updateOne(
            {
              _id: application._id,
              status: {
                $in: [SPOC_APPROVED_STATUS, PENDING_ADMIN_STATUS],
              },
            },
            {
              $set: {
                status: PENDING_ADMIN_STATUS,
                noc: existingNoc._id,
                nocGeneratedAt: existingNoc.generatedAt,
                nocSentAt: null,
              },
            },
            {
              session,
              runValidators: true,
            },
          );
        } else if (application.status !== NOC_SENT_STATUS) {
          throw new APIERR(
            HTTP_STATUS.BAD_REQUEST,
            "Application is not eligible for NOC generation",
          );
        }
        generatedNoc = existingNoc;
        return;
      }

      // Only SPOC-approved applications can generate NOC
      if (application.status !== SPOC_APPROVED_STATUS) {
        throw new APIERR(
          HTTP_STATUS.BAD_REQUEST,
          "NOC can only be generated for an application approved by SPOC",
        );
      }

      // Fetch student as plain object
      const student = await Student.findById(idOf(application.student))
        .session(session)
        .lean();

      if (!student) {
        throw new APIERR(HTTP_STATUS.NOT_FOUND, "Student not found");
      }

      if (!application.organisation) {
        throw new APIERR(HTTP_STATUS.NOT_FOUND, "Organisation not found");
      }

      const department = student.department || application.department;

      if (!department) {
        throw new APIERR(
          HTTP_STATUS.BAD_REQUEST,
          "Student department is required",
        );
      }

      // Create unique NOC reference number
      const referenceNumber = await createNocReference({
        department,
        session,
      });

      const generatedAt = new Date();
      const academicYear = Number(
        new Intl.DateTimeFormat("en", {
          timeZone: "Asia/Kolkata",
          year: "numeric",
        }).format(generatedAt),
      );

      // Generate NOC PDF
      const pdfBuffer = await buildNocPdfBuffer({
        application,
        student,
        referenceNumber,
        generatedAt,
        academicYear,
        department,
        spocIds: [generatedBy],
        admin: adminUser,
      });
      validatePdfBuffer(pdfBuffer);
      const fileName = buildNocFileName(referenceNumber);

      // Upload PDF to Google Drive
      const savedFile = await saveNocPdf({
        pdfBuffer,
        academicYear,
        department: getDepartmentCode(department),
        fileName,
      });

      // Track uploaded files for transaction cleanup
      if (savedFile?.driveFileId) {
        savedDriveFileIds.add(savedFile.driveFileId);
      }

      validateSavedFile(savedFile);

      // Create NOC record in MongoDB
      const [noc] = await NOC.create(
        [
          {
            application: application._id,
            student: student._id,
            organisation: idOf(application.organisation),
            referenceNumber,
            generatedBy,
            generatedAt,
            academicYear,
            department,
            storageProvider: savedFile.storageProvider,
            driveFileId: savedFile.driveFileId,
            fileName: savedFile.fileName || fileName,
            filePath: savedFile.driveFileId,
            fileUrl: `/applications/spoc/${application._id}/noc/pdf`,
            fileMimeType: savedFile.mimeType || "application/pdf",
            fileSize: savedFile.fileSize || pdfBuffer.length,
            status: "generated",
          },
        ],
        { session },
      );

      // Forward generated NOC to Admin
      const updateResult = await StudentApplication.updateOne(
        {
          _id: application._id,
          status: "approved_by_spoc",
        },
        {
          $set: {
            status: "pending_admin_approval",
            noc: noc._id,
            nocGeneratedAt: generatedAt,
            nocSentAt: null,
          },
        },
        {
          session,
          runValidators: true,
        },
      );

      if (updateResult.modifiedCount !== 1) {
        throw new APIERR(
          409,
          "Application status changed during NOC generation",
        );
      }

      generatedNoc = noc;

      if (updateResult.modifiedCount !== 1) {
        throw new APIERR(
          409,
          "Application status changed during NOC generation",
        );
      }

      generatedNoc = noc;
    });

    // Clean files created by failed transaction retries
    await cleanupOrphanDriveFiles(savedDriveFileIds);

    console.info(
      `NOC ${generatedNoc.referenceNumber} generated and available for admin approval`,
    );

    return generatedNoc;
  } catch (error) {
    await cleanupOrphanDriveFiles(savedDriveFileIds);

    throw error;
  } finally {
    await session.endSession();
  }
};

/* 
 GENERATE BULK NOCs

Applications are grouped by organisation and department.
All generated NOCs are forwarded to Admin.
No NOC email is sent from this function.
 */
export const generateBulkNoc = async ({ applicationIds, generatedBy }) => {
  if (!Array.isArray(applicationIds) || applicationIds.length === 0) {
    throw new APIERR(
      HTTP_STATUS.BAD_REQUEST,
      "applicationIds must be a non-empty array",
    );
  }

  validateObjectId(generatedBy, "Invalid SPOC user ID");
  // Remove duplicate application IDs
  const uniqueIds = [...new Set(applicationIds.map(String))];
  uniqueIds.forEach((id) =>
    validateObjectId(id, `Invalid application ID: ${id}`),
  );

  const adminUser = await getHeadAdmin();
  const session = await mongoose.startSession();
  const savedDriveFileIds = new Set();
  let result = null;

  try {
    await session.withTransaction(async () => {
      const groupsResult = [];
      const skipped = [];

      // Fetch applications
      const applications = await StudentApplication.find({
        _id: {
          $in: uniqueIds,
        },
      })
        .populate("student")
        .populate("organisation")
        .session(session);

      const foundIds = new Set(
        applications.map((application) => String(application._id)),
      );

      // Track missing applications
      for (const id of uniqueIds) {
        if (!foundIds.has(id)) {
          skipped.push({
            applicationId: id,

            reason: "Application not found",
          });
        }
      }

      // Check existing NOC records
      const existingNocs = await NOC.find({
        application: {
          $in: uniqueIds,
        },
      })
        .session(session)
        .lean();

      const existingNocMap = new Map(
        existingNocs.map((noc) => [String(noc.application), noc]),
      );

      // Filter eligible applications
      const eligible = [];

      for (const application of applications) {
        const existingNoc = existingNocMap.get(String(application._id));

        if (existingNoc) {
          if (
            existingNoc.status === "generated" &&
            application.status === SPOC_APPROVED_STATUS &&
            String(existingNoc.student) === String(idOf(application.student)) &&
            String(existingNoc.organisation) ===
              String(idOf(application.organisation))
          ) {
            await StudentApplication.updateOne(
              {
                _id: application._id,
                status: SPOC_APPROVED_STATUS,
              },
              {
                $set: {
                  status: PENDING_ADMIN_STATUS,
                  noc: existingNoc._id,
                  nocGeneratedAt: existingNoc.generatedAt,
                  nocSentAt: null,
                },
              },
              { session },
            );
          }

          skipped.push({
            applicationId: String(application._id),
            reason: "NOC already generated",
          });

          continue;
        }

        if (application.noc) {
          skipped.push({
            applicationId: String(application._id),
            reason:
              "Application has an existing NOC reference that requires verification",
          });

          continue;
        }

        if (application.status !== SPOC_APPROVED_STATUS) {
          skipped.push({
            applicationId: String(application._id),
            reason: `Application status is ${application.status}`,
          });

          continue;
        }

        if (!application.organisation) {
          skipped.push({
            applicationId: String(application._id),
            reason: "Organisation not found",
          });

          continue;
        }

        eligible.push(application);
      }

      // Fetch student records as plain objects
      const students = await Student.find({
        _id: {
          $in: eligible
            .map((application) => idOf(application.student))
            .filter(isValidId),
        },
      })
        .session(session)
        .lean();

      const studentMap = new Map(
        students.map((student) => [String(student._id), student]),
      );

      // Group applications
      const groups = new Map();

      for (const application of eligible) {
        const student = studentMap.get(String(idOf(application.student)));

        if (!student) {
          skipped.push({
            applicationId: String(application._id),
            reason: "Student not found",
          });

          continue;
        }
        const department = student.department || application.department;
        if (!department) {
          skipped.push({
            applicationId: String(application._id),
            reason: "Student department is required",
          });
          continue;
        }
        const organisationId = String(idOf(application.organisation));
        const departmentCode = getDepartmentCode(department);

        // Keep students with different internship details
        // or different reviewers in separate PDFs.
        const key = JSON.stringify([
          organisationId,
          departmentCode,
          application.designation,
          application.organisationsEmployye,
          application.semester,
          application.tentativeStartDate,
          application.tentativeEndDate,
          String(idOf(application.tpoReviewedBy)),
          String(idOf(application.spocReviewedBy)),
        ]);

        if (!groups.has(key)) {
          groups.set(key, {
            organisationId,
            departmentCode,
            department,
            items: [],
          });
        }

        groups.get(key).items.push({
          application,
          student,
        });
      }

      // Generate one PDF for each eligible group
      for (const group of groups.values()) {
        // Create group reference number
        const referenceNumber = await createNocReference({
          department: group.department,
          session,
        });
        const generatedAt = new Date();
        const academicYear = Number(
          new Intl.DateTimeFormat("en", {
            timeZone: "Asia/Kolkata",
            year: "numeric",
          }).format(generatedAt),
        );

        // Generate group NOC PDF
        const pdfBuffer = await buildBulkNocPdfBuffer({
          items: group.items,
          referenceNumber,
          generatedAt,
          academicYear,
          department: group.department,
          spocIds: [generatedBy],
          admin: adminUser,
        });

        validatePdfBuffer(pdfBuffer);
        const fileName = buildNocFileName(referenceNumber);
        // Upload bulk PDF to Google Drive
        const savedFile = await saveNocPdf({
          pdfBuffer,
          academicYear,
          department: group.departmentCode,
          fileName,
        });
        // Track uploaded files
        if (savedFile?.driveFileId) {
          savedDriveFileIds.add(savedFile.driveFileId);
        }
        validateSavedFile(savedFile);
        // Create one NOC record per student application
        const nocDocs = await NOC.create(
          group.items.map(({ application, student }) => ({
            application: application._id,
            student: student._id,
            organisation: idOf(application.organisation),
            referenceNumber,
            generatedBy,
            generatedAt,
            academicYear,
            department: group.department,
            storageProvider: savedFile.storageProvider,
            driveFileId: savedFile.driveFileId,
            fileName: savedFile.fileName || fileName,
            filePath: savedFile.driveFileId,
            fileUrl: `/applications/spoc/${application._id}/noc/pdf`,
            fileMimeType: savedFile.mimeType || "application/pdf",
            fileSize: savedFile.fileSize || pdfBuffer.length,
            status: "generated",
          })),
          {
            session,
            ordered: true,
          },
        );

        // Forward all generated NOCs to Admin
        const updateResult = await StudentApplication.bulkWrite(
          nocDocs.map((noc) => ({
            updateOne: {
              filter: {
                _id: noc.application,
                status: SPOC_APPROVED_STATUS,
              },
              update: {
                $set: {
                  status: PENDING_ADMIN_STATUS,
                  noc: noc._id,
                  nocGeneratedAt: generatedAt,
                  nocSentAt: null,
                },
              },
            },
          })),
          {
            session,
            ordered: true,
          },
        );

        if (updateResult.modifiedCount !== nocDocs.length) {
          throw new APIERR(
            409,
            "One or more application statuses changed during bulk NOC generation",
          );
        }

        groupsResult.push({
          referenceNumber,
          department: group.departmentCode,
          organisation: group.organisationId,
          applicationIds: nocDocs.map((noc) => String(noc.application)),
          nocs: nocDocs,
        });
      }

      result = {
        groups: groupsResult,
        skipped,
      };
    });

    await cleanupOrphanDriveFiles(savedDriveFileIds);

    console.info(
      `${result.groups.length} NOC groups generated and available for Admin approval`,
    );

    return result;
  } catch (error) {
    await cleanupOrphanDriveFiles(savedDriveFileIds);

    throw error;
  } finally {
    await session.endSession();
  }
};

// ============================================================
// REGENERATE EXISTING NOC
//
// Allowed only before Admin dispatch.
//
// Preserves:
// - NOC record
// - Reference number
// - Generation date
// - Academic year
//
// No email is sent here.
// ============================================================

export const regenerateNoc = async ({ applicationId, generatedBy }) => {
  validateObjectId(applicationId, "Invalid application ID");
  validateObjectId(generatedBy, "Invalid SPOC user ID");
  const application = await StudentApplication.findById(applicationId)
    .populate("student")
    .populate("organisation");

  if (!application) {
    throw new APIERR(HTTP_STATUS.NOT_FOUND, "Application not found");
  }

  // Prevent modification of NOCs already sent by Admin
  if (application.status === NOC_SENT_STATUS) {
    throw new APIERR(
      HTTP_STATUS.BAD_REQUEST,
      "NOC has already been approved and sent by Admin",
    );
  }

  if (
    ![SPOC_APPROVED_STATUS, PENDING_ADMIN_STATUS].includes(application.status)
  ) {
    throw new APIERR(
      HTTP_STATUS.BAD_REQUEST,
      "Application is not eligible for NOC regeneration",
    );
  }

  // Find existing NOC
  const noc = await NOC.findOne({
    application: applicationId,
  });

  if (!noc) {
    throw new APIERR(
      HTTP_STATUS.NOT_FOUND,
      "NOC has not been generated for this application yet",
    );
  }

  if (noc.status === "revoked") {
    throw new APIERR(
      HTTP_STATUS.BAD_REQUEST,
      "Cannot regenerate a revoked NOC",
    );
  }

  // Prevent regenerating just one record of a shared PDF
  const sharedNocCount = noc.driveFileId
    ? await NOC.countDocuments({
        driveFileId: noc.driveFileId,
      })
    : 1;

  if (sharedNocCount > 1) {
    throw new APIERR(
      HTTP_STATUS.BAD_REQUEST,
      "This NOC belongs to a shared bulk PDF and must be regenerated as a group",
    );
  }

  // Fetch plain student object
  const student = await Student.findById(idOf(application.student)).lean();

  if (!student) {
    throw new APIERR(HTTP_STATUS.NOT_FOUND, "Student not found");
  }

  if (!application.organisation) {
    throw new APIERR(HTTP_STATUS.NOT_FOUND, "Organisation not found");
  }

  const department =
    noc.department || student.department || application.department;

  if (!department) {
    throw new APIERR(HTTP_STATUS.BAD_REQUEST, "Student department is required");
  }

  const adminUser = await getHeadAdmin();

  // Regenerate PDF using existing reference number
  const pdfBuffer = await buildNocPdfBuffer({
    application,
    student,
    referenceNumber: noc.referenceNumber,
    generatedAt: noc.generatedAt,
    academicYear: noc.academicYear,
    department,
    spocIds: [noc.generatedBy, generatedBy].filter(Boolean),
    admin: adminUser,
  });
  validatePdfBuffer(pdfBuffer);
  const fileName = buildNocFileName(noc.referenceNumber);

  // Upload regenerated PDF
  const savedFile = await saveNocPdf({
    pdfBuffer,
    academicYear: noc.academicYear,
    department: getDepartmentCode(department),
    fileName,
  });

  const newDriveFileIds = new Set();

  if (savedFile?.driveFileId) {
    newDriveFileIds.add(savedFile.driveFileId);
  }

  try {
    validateSavedFile(savedFile);
  } catch (error) {
    await cleanupOrphanDriveFiles(newDriveFileIds);

    throw error;
  }

  const previousStorageProvider = noc.storageProvider;
  const previousDriveFileId = noc.driveFileId;
  const session = await mongoose.startSession();
  let updatedNoc = null;

  try {
    await session.withTransaction(async () => {
      const currentApplication =
        await StudentApplication.findById(applicationId).session(session);

      if (
        !currentApplication ||
        ![SPOC_APPROVED_STATUS, PENDING_ADMIN_STATUS].includes(
          currentApplication.status,
        )
      ) {
        throw new APIERR(
          409,
          "Application is no longer eligible for regeneration",
        );
      }

      updatedNoc = await NOC.findOneAndUpdate(
        {
          _id: noc._id,
          status: "generated",
          driveFileId: previousDriveFileId,
        },

        {
          $set: {
            storageProvider: savedFile.storageProvider,
            driveFileId: savedFile.driveFileId,
            fileName: savedFile.fileName || fileName,
            filePath: savedFile.driveFileId,
            fileUrl: `/applications/spoc/${application._id}/noc/pdf`,
            fileMimeType: savedFile.mimeType || "application/pdf",
            fileSize: savedFile.fileSize || pdfBuffer.length,
          },
        },
        {
          new: true,
          session,
          runValidators: true,
        },
      );

      if (!updatedNoc) {
        throw new APIERR(409, "NOC was modified during regeneration");
      }

      // Keep application waiting for Admin approval
      await StudentApplication.updateOne(
        {
          _id: application._id,
          status: {
            $in: [SPOC_APPROVED_STATUS, PENDING_ADMIN_STATUS],
          },
        },

        {
          $set: {
            status: PENDING_ADMIN_STATUS,
            noc: updatedNoc._id,
            nocGeneratedAt: updatedNoc.generatedAt,
            nocSentAt: null,
          },
        },
        {
          session,
          runValidators: true,
        },
      );
    });
  } catch (error) {
    await cleanupOrphanDriveFiles(newDriveFileIds);

    throw error;
  } finally {
    await session.endSession();
  }

  // Delete previous PDF only if no NOC references it
  if (
    previousStorageProvider === "google_drive" &&
    previousDriveFileId &&
    previousDriveFileId !== savedFile.driveFileId
  ) {
    await cleanupOrphanDriveFiles(new Set([previousDriveFileId]));
  }

  console.info(
    `NOC ${updatedNoc.referenceNumber} regenerated and available for Admin approval`,
  );

  return updatedNoc;
};

// Get NOC by application
export const getNocByApplication = async (applicationId) => {
  validateObjectId(applicationId, "Invalid application ID");

  const noc = await NOC.findOne({
    application: applicationId,
  })
    .populate("student")
    .populate("organisation");

  if (!noc) {
    throw new APIERR(
      HTTP_STATUS.NOT_FOUND,
      "NOC not found for this application",
    );
  }

  return noc;
};

// Get all SPOC NOCs
export const getSpocNocs = async () => {
  return NOC.find({
    status: "generated",
  })
    .populate("student")
    .populate("organisation")
    .sort({
      generatedAt: -1,
    });
};

// Get applications Review History
export const getApplicationReviews = async (applicationId) => {
  validateObjectId(applicationId, "Invalid application ID");

  return ApplicationReview.find({
    application: applicationId,
  })
    .sort({
      createdAt: -1,
    })
    .lean();
};
