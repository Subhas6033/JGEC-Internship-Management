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
import {
  APPLICATION_UPDATE_FIELDS,
  normalizeApplicationUpdateFields,
} from "../../config/applicationUpdate.config.js";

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
  for (const driveFileId of new Set(driveFileIds)) {
    if (!driveFileId) {
      continue;
    }

    try {
      const referencedNoc = await NOC.exists({
        $or: [
          {
            driveFileId,
          },
          {
            lastDispatchedDriveFileId: driveFileId,
          },
          {
            "revisionHistory.driveFileId": driveFileId,
          },
          {
            storageProvider: "google_drive",
            filePath: driveFileId,
          },
        ],
      });

      if (!referencedNoc) {
        await deleteNocPdf(driveFileId);

        console.info(`Unreferenced NOC PDF deleted: ${driveFileId}`);
      } else {
        console.info(
          `NOC PDF retained for current or historical records: ${driveFileId}`,
        );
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

  primary.mixedAcademicDetails =
    new Set(applicationsData.map((application) => String(application.semester)))
      .size > 1;

  if (
    new Set(
      applicationsData.map((application) =>
        JSON.stringify([
          application.designation,
          application.organisationsEmployye,
        ]),
      ),
    ).size > 1
  ) {
    primary.designation = "Internship Coordinator";
    primary.organisationsEmployye = "";
  }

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
      returnDocument: "after",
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
    .populate("tpoReviewedBy", "fullName name email department")
    .populate("spocReviewedBy", "fullName name email");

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
  requestedFields = [],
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

  const updateFields = normalizeApplicationUpdateFields(requestedFields);
  if (
    normalizedDecision === "send_back" &&
    (!reviewReason ||
      !updateFields.length ||
      updateFields.length !== requestedFields?.length)
  ) {
    throw new APIERR(
      HTTP_STATUS.BAD_REQUEST,
      "A reason and at least one valid application field are required to send back",
    );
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
    application.updateRequiredFields = [];
  }

  // TPO rejection
  else if (normalizedDecision === "reject") {
    application.status = "rejected";
    application.rejectionReason = reviewReason;
    application.rejectedBy = "tpo";
    application.updateRequiredReason = "";
    application.updateRequiredBy = null;
    application.updateRequiredFields = [];
  }

  // Send application back for corrections
  else {
    application.status = "update_required";
    application.updateRequiredReason = reviewReason;
    application.updateRequiredBy = "tpo";
    application.updateRequiredFields = updateFields;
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
  requestedFields = [],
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

  const updateFields = normalizeApplicationUpdateFields(requestedFields);
  if (
    normalizedDecision === "send_back" &&
    (!reviewReason ||
      !updateFields.length ||
      updateFields.length !== requestedFields?.length)
  ) {
    throw new APIERR(
      HTTP_STATUS.BAD_REQUEST,
      "A reason and at least one valid application field are required to send back",
    );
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
      application.updateRequiredFields = [];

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
    application.updateRequiredFields = [];
  }

  // ==========================================================
  // SEND BACK FOR CORRECTIONS
  // ==========================================================
  else {
    application.status = "update_required";

    application.updateRequiredReason = reviewReason;
    application.updateRequiredBy = "spoc";
    application.updateRequiredFields = updateFields;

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
export const resubmitApplication = async ({
  applicationId,
  studentId,
  updates = {},
}) => {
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

  const requestedFields = normalizeApplicationUpdateFields(
    application.updateRequiredFields,
  );
  const editableFields = requestedFields.length
    ? requestedFields
    : Object.keys(APPLICATION_UPDATE_FIELDS);

  if (!application.updateRequiredBy) {
    throw new APIERR(
      HTTP_STATUS.BAD_REQUEST,
      "The application review stage could not be determined",
    );
  }

  // Only fields explicitly requested by the reviewer can be changed here.
  for (const field of editableFields) {
    if (!Object.prototype.hasOwnProperty.call(updates, field)) {
      throw new APIERR(
        HTTP_STATUS.BAD_REQUEST,
        `Please provide the requested ${field} update`,
      );
    }
  }

  const nextValues = {};
  for (const field of editableFields) {
    const value = updates[field];
    if (field === "tentativeStartDate" || field === "tentativeEndDate") {
      const date = new Date(value);
      if (!value || Number.isNaN(date.getTime())) {
        throw new APIERR(
          HTTP_STATUS.BAD_REQUEST,
          `A valid ${field} is required`,
        );
      }
      nextValues[field] = date;
    } else if (field === "tentativeWorkLocations") {
      const locations = Array.isArray(value)
        ? value
        : typeof value === "string"
          ? value.split(/\r?\n/)
          : [];
      const cleanedLocations = locations
        .filter((location) => typeof location === "string")
        .map((location) => location.trim())
        .filter(Boolean);
      if (!cleanedLocations.length || cleanedLocations.length > 10) {
        throw new APIERR(
          HTTP_STATUS.BAD_REQUEST,
          "Provide between 1 and 10 valid work locations",
        );
      }
      nextValues[field] = cleanedLocations;
    } else if (field === "organisationsEmployye" || field === "designation") {
      if (
        typeof value !== "string" ||
        !value.trim() ||
        value.trim().length > 200
      ) {
        throw new APIERR(
          HTTP_STATUS.BAD_REQUEST,
          `${field} must contain between 1 and 200 characters`,
        );
      }
      nextValues[field] = value.trim();
    } else if (field === "modeOfInternship") {
      if (!["onsite", "remote", "hybrid"].includes(value)) {
        throw new APIERR(HTTP_STATUS.BAD_REQUEST, "Invalid internship mode");
      }
      nextValues[field] = value;
    } else if (field === "internshipType") {
      if (
        !["summer", "winter", "semester", "fulltime", "others"].includes(value)
      ) {
        throw new APIERR(HTTP_STATUS.BAD_REQUEST, "Invalid internship type");
      }
      nextValues[field] = value;
    }
  }

  const nextStart =
    nextValues.tentativeStartDate || application.tentativeStartDate;
  const nextEnd = nextValues.tentativeEndDate || application.tentativeEndDate;
  if (nextEnd < nextStart) {
    throw new APIERR(
      HTTP_STATUS.BAD_REQUEST,
      "Internship end date cannot be before the start date",
    );
  }

  const sendBackBy = application.updateRequiredBy;
  // A SPOC send-back returns directly to SPOC review. A TPO send-back
  // returns to the TPO review queue. The conditional write prevents replay.
  const resubmittedApplication = await StudentApplication.findOneAndUpdate(
    {
      _id: application._id,
      student: studentId,
      status: "update_required",
      updateRequiredBy: sendBackBy,
    },
    {
      $set: {
        ...nextValues,
        status: sendBackBy === "spoc" ? "under_spoc_review" : "submitted",
        updateRequiredReason: "",
        updateRequiredBy: null,
        updateRequiredFields: [],
        rejectionReason: "",
        rejectedBy: null,
        tpoReviewedBy: null,
        tpoReviewedAt: null,
        spocReviewedBy: null,
        spocReviewedAt: null,
      },
    },
    { returnDocument: "after", runValidators: true },
  );
  if (!resubmittedApplication) {
    throw new APIERR(
      HTTP_STATUS.CONFLICT,
      "This application has already been resubmitted. Refresh and try again.",
    );
  }

  const student = await Student.findById(studentId)
    .select("fullName name department")
    .lean();

  try {
    await publishEvent({
      type:
        sendBackBy === "spoc"
          ? T.APPLICATION_RESUBMITTED_TO_SPOC
          : T.APPLICATION_SUBMITTED,
      application: resubmittedApplication._id,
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

  return resubmittedApplication;
};

const dateKey = (value) => {
  const date = new Date(value);

  if (!value || Number.isNaN(date.getTime())) {
    throw new APIERR(HTTP_STATUS.BAD_REQUEST, "Invalid internship date");
  }

  return date.toISOString().slice(0, 10);
};

const dateRange = (value) => {
  const start = new Date(`${dateKey(value)}T00:00:00.000Z`);

  const end = new Date(start);

  end.setUTCDate(end.getUTCDate() + 1);

  return {
    $gte: start,
    $lt: end,
  };
};

const getNocVersion = (noc) => {
  if (!noc) {
    return 0;
  }

  return Math.max(1, Number(noc.groupVersion) || 0);
};

const getApplicationSentVersion = (application, noc) => {
  const sentVersion = Number(application.nocSentVersion || 0);

  if (sentVersion > 0) {
    return sentVersion;
  }

  const lastDispatchedVersion = Number(noc?.lastDispatchedVersion || 0);

  if (lastDispatchedVersion > 0) {
    return lastDispatchedVersion;
  }

  // Backwards compatibility with legacy NOCs.
  if (application.status === NOC_SENT_STATUS || application.nocSentAt) {
    return getNocVersion(noc);
  }

  return 0;
};

const getNocGroupKey = (application, department) => {
  return JSON.stringify([
    String(idOf(application.organisation)),
    getDepartmentCode(department),
    dateKey(application.tentativeStartDate),
    dateKey(application.tentativeEndDate),
  ]);
};

const buildNocRevisionHistory = ({ existingNocs, anchor }) => {
  const history = Array.isArray(anchor?.revisionHistory)
    ? anchor.revisionHistory.map((item) =>
        typeof item.toObject === "function" ? item.toObject() : { ...item },
      )
    : [];

  const existingFiles = new Map();

  for (const noc of existingNocs) {
    if (noc.storageProvider !== "google_drive" || !noc.driveFileId) {
      continue;
    }

    const key = noc.driveFileId;

    if (!existingFiles.has(key)) {
      existingFiles.set(key, {
        version: getNocVersion(noc),
        referenceNumber: noc.referenceNumber,
        driveFileId: noc.driveFileId,
        fileName: noc.fileName,
        generatedAt: noc.generatedAt,
        applicationIds: [],
      });
    }

    existingFiles.get(key).applicationIds.push(noc.application);
  }

  const recordedFiles = new Set(history.map((item) => item.driveFileId));

  for (const revision of existingFiles.values()) {
    if (!recordedFiles.has(revision.driveFileId)) {
      history.push(revision);

      recordedFiles.add(revision.driveFileId);
    }
  }

  return history;
};

// Generate Single NOC
const generateGroupedNoc = async ({
  applicationId,
  generatedBy,
  regenerate = false,
}) => {
  validateObjectId(applicationId, "Invalid application ID");
  validateObjectId(generatedBy, "Invalid SPOC user ID");

  const admin = await getHeadAdmin();
  const savedDriveFileIds = new Set();

  let result = null;

  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      const session = await mongoose.startSession();

      try {
        await session.withTransaction(async () => {
          result = null;

          const application = await StudentApplication.findById(applicationId)
            .populate("student")
            .populate("organisation")
            .session(session);

          if (!application) {
            throw new APIERR(HTTP_STATUS.NOT_FOUND, "Application not found");
          }

          const student = application.student;

          if (!student || !application.organisation || !student.department) {
            throw new APIERR(
              HTTP_STATUS.BAD_REQUEST,
              "Student, organisation and department are required",
            );
          }

          const organisation = idOf(application.organisation);
          const department = getDepartmentCode(student.department);
          const groupKey = getNocGroupKey(application, department);
          const eligibleStatuses = [
            SPOC_APPROVED_STATUS,
            PENDING_ADMIN_STATUS,
            NOC_SENT_STATUS,
          ];

          if (!eligibleStatuses.includes(application.status)) {
            throw new APIERR(
              HTTP_STATUS.BAD_REQUEST,
              "Application is not eligible for NOC generation",
            );
          }

          const current = await NOC.findOne({
            application: application._id,
          }).session(session);

          if (current && current.status !== "generated") {
            throw new APIERR(HTTP_STATUS.BAD_REQUEST, "NOC has been revoked");
          }

          if (
            current &&
            (String(current.student) !== String(student._id) ||
              String(current.organisation) !== String(organisation))
          ) {
            throw new APIERR(409, "NOC does not match the application");
          }

          if (regenerate && !current) {
            throw new APIERR(
              HTTP_STATUS.NOT_FOUND,
              "NOC has not been generated",
            );
          }

          if (application.status === NOC_SENT_STATUS && !current) {
            throw new APIERR(409, "Dispatched application has no NOC record");
          }

          // Find the permanent NOC group.
          const anchor = await NOC.findOne({
            groupKey,
            groupAnchor: true,
          }).session(session);

          if (current?.groupKey && (!anchor || current.groupKey !== groupKey)) {
            throw new APIERR(409, "NOC group membership changed");
          }

          // Only an actively running dispatch blocks generation.
          // Previously completed dispatches do not block new students.
          if (anchor?.dispatchInProgress) {
            throw new APIERR(
              409,
              "NOC dispatch is currently in progress. Please retry.",
            );
          }

          if (anchor?.status === "revoked") {
            throw new APIERR(409, "The matching NOC group has been revoked");
          }

          // Include previously dispatched applications.
          const candidates = await StudentApplication.find({
            organisation,

            tentativeStartDate: dateRange(application.tentativeStartDate),

            tentativeEndDate: dateRange(application.tentativeEndDate),

            status: {
              $in: eligibleStatuses,
            },
          })
            .populate("student")
            .populate("organisation")
            .sort({ _id: 1 })
            .session(session);

          const matching = candidates.filter(
            (item) =>
              item.student &&
              getDepartmentCode(item.student.department) === department,
          );

          if (
            !matching.length ||
            !matching.some((item) => String(item._id) === String(applicationId))
          ) {
            throw new APIERR(409, "No matching approved applications");
          }

          const matchingIds = matching.map((item) => item._id);

          const existing = await NOC.find({
            application: {
              $in: matchingIds,
            },
          }).session(session);

          const byApplication = new Map(
            existing.map((noc) => [String(noc.application), noc]),
          );

          if (existing.some((noc) => noc.dispatchInProgress)) {
            throw new APIERR(
              409,
              "A matching NOC dispatch is currently in progress",
            );
          }

          if (existing.some((noc) => noc.status !== "generated")) {
            throw new APIERR(409, "A matching NOC has been revoked");
          }

          if (
            existing.some((noc) => noc.groupKey && noc.groupKey !== groupKey)
          ) {
            throw new APIERR(409, "A matching NOC belongs to another group");
          }

          // Validate application-to-NOC relationships.
          for (const item of matching) {
            const noc = byApplication.get(String(item._id));

            if (item.noc && String(item.noc) !== String(noc?._id)) {
              throw new APIERR(
                409,
                "An application has an inconsistent NOC reference",
              );
            }

            if ((item.status === NOC_SENT_STATUS || item.nocSentAt) && !noc) {
              throw new APIERR(
                409,
                "A previously dispatched application has no NOC record",
              );
            }

            if (
              noc &&
              (String(noc.student) !== String(item.student._id) ||
                String(noc.organisation) !== String(organisation))
            ) {
              throw new APIERR(
                409,
                "An existing NOC does not match its application",
              );
            }
          }

          // Support old NOCs created before group metadata existed.
          const legacyNocs = existing.filter((noc) => !noc.groupKey);

          const legacyReferences = [
            ...new Set(
              legacyNocs.map((noc) => noc.referenceNumber).filter(Boolean),
            ),
          ];

          if (legacyReferences.length) {
            const outsideGroupNoc = await NOC.exists({
              referenceNumber: {
                $in: legacyReferences,
              },
              application: {
                $nin: matchingIds,
              },
            }).session(session);

            if (outsideGroupNoc) {
              throw new APIERR(
                409,
                "A legacy reference is shared with applications outside this group",
              );
            }
          }

          const legacyNoc = [...legacyNocs].sort(
            (a, b) =>
              new Date(a.generatedAt).getTime() -
                new Date(b.generatedAt).getTime() ||
              String(a._id).localeCompare(String(b._id)),
          )[0];

          if (anchor) {
            const members = await NOC.find({
              groupKey,
            }).session(session);

            const matchingIdSet = new Set(matchingIds.map(String));

            if (
              members.some((noc) => !matchingIdSet.has(String(noc.application)))
            ) {
              throw new APIERR(409, "Existing NOC group membership changed");
            }

            // Avoid regenerating the same NOC unnecessarily.
            const alreadyGrouped = matching.every((item) => {
              const noc = byApplication.get(String(item._id));

              return (
                noc &&
                noc.groupKey === groupKey &&
                noc.referenceNumber === anchor.referenceNumber &&
                noc.driveFileId === anchor.driveFileId &&
                Number(noc.groupVersion || 0) ===
                  Number(anchor.groupVersion || 0) &&
                item.status !== SPOC_APPROVED_STATUS
              );
            });

            if (!regenerate && current && alreadyGrouped) {
              result = current;
              return;
            }

            // Force a write conflict if Admin starts dispatch
            // during the generation transaction.
            const locked = await NOC.updateOne(
              {
                _id: anchor._id,
                status: "generated",
                dispatchInProgress: {
                  $ne: true,
                },
              },
              {
                $inc: {
                  groupVersion: 1,
                },
              },
              {
                session,
              },
            );

            if (!locked.matchedCount) {
              throw new APIERR(409, "NOC group is currently being dispatched");
            }
          }

          const primaryNoc = anchor || legacyNoc;

          // Reuse the original reference number.
          const referenceNumber =
            primaryNoc?.referenceNumber ||
            (await createNocReference({
              department,
              session,
            }));

          const primaryId = String(primaryNoc?.application || application._id);
          const generatedAt = new Date();
          const academicYear =
            primaryNoc?.academicYear ||
            Number(
              new Intl.DateTimeFormat("en", {
                timeZone: "Asia/Kolkata",
                year: "numeric",
              }).format(generatedAt),
            );

          const groupVersion =
            Math.max(0, ...existing.map((noc) => getNocVersion(noc))) + 1;

          // Preserve every existing PDF before replacing the current one.
          const revisionHistory = buildNocRevisionHistory({
            existingNocs: existing,
            anchor,
          });

          // Retain the existing organisation Gmail draft.
          const draftRecords = existing.filter(
            (noc) => noc.organisationDraftId,
          );

          const distinctDrafts = new Set(
            draftRecords.map(
              (noc) =>
                `${noc.organisationDraftMailbox}:${noc.organisationDraftId}`,
            ),
          );

          if (distinctDrafts.size > 1) {
            throw new APIERR(
              409,
              "Multiple legacy organisation drafts exist. Reconcile the drafts before merging this group.",
            );
          }

          const previousDraft = draftRecords[0] || null;

          const previousDraftVersion =
            Number(previousDraft?.organisationDraftVersion) ||
            (previousDraft ? getNocVersion(previousDraft) : 0);

          // Capture previously dispatched versions before
          // updating the NOC records.
          const previousDispatches = new Map(
            matching.map((item) => {
              const noc = byApplication.get(String(item._id));

              const sentVersion = getApplicationSentVersion(item, noc);

              return [
                String(item._id),
                {
                  sentVersion,
                  sentAt: item.nocSentAt || noc?.lastDispatchedAt || null,
                  driveFileId:
                    noc?.lastDispatchedDriveFileId ||
                    (sentVersion > 0 ? noc?.driveFileId : null),
                },
              ];
            }),
          );

          // Keep the group anchor first.
          matching.sort(
            (a, b) =>
              Number(String(b._id) === primaryId) -
              Number(String(a._id) === primaryId),
          );

          const items = matching.map((item) => ({
            application: item,
            student: {
              ...item.student.toObject(),
              semester: item.semester,
            },
          }));

          // Preserve the base reference in MongoDB.
          // Show the revision number in the generated document.
          const documentReference = referenceNumber;

          const pdfBuffer = await buildBulkNocPdfBuffer({
            items,
            referenceNumber: documentReference,
            generatedAt,
            academicYear,
            department,
            spocIds: [generatedBy],
            admin,
          });

          validatePdfBuffer(pdfBuffer);

          const fileName = buildNocFileName(
            `${referenceNumber}-V${groupVersion}`,
          );

          const savedFile = await saveNocPdf({
            pdfBuffer,
            academicYear,
            department,
            fileName,
          });

          if (savedFile?.driveFileId) {
            savedDriveFileIds.add(savedFile.driveFileId);
          }

          validateSavedFile(savedFile);

          const storage = {
            storageProvider: savedFile.storageProvider,
            driveFileId: savedFile.driveFileId,
            fileName: savedFile.fileName || fileName,
            filePath: savedFile.driveFileId,
            fileMimeType: savedFile.mimeType || "application/pdf",
            fileSize: savedFile.fileSize ?? pdfBuffer.length,
          };

          const groupData = {
            ...storage,
            referenceNumber,
            generatedAt,
            academicYear,
            department,
            groupKey,
            groupVersion,
            generatedBy,
            dispatchStartedAt: null,
            dispatchInProgress: false,
            dispatchToken: null,
            // Preserve the Gmail draft ID for future updates.
            organisationDraftId: previousDraft?.organisationDraftId || null,
            organisationDraftMailbox:
              previousDraft?.organisationDraftMailbox || null,
            organisationDraftCreatedAt:
              previousDraft?.organisationDraftCreatedAt || null,
            organisationDraftUpdatedAt:
              previousDraft?.organisationDraftUpdatedAt || null,
            organisationDraftVersion: previousDraftVersion,
            organisationDraftStatus: "pending",
            organisationDraftError: null,
          };

          for (const item of matching) {
            let noc = byApplication.get(String(item._id));
            const isGroupAnchor = String(item._id) === primaryId;
            const previousDispatch = previousDispatches.get(String(item._id));
            const sentVersion = previousDispatch?.sentVersion || 0;
            const payload = {
              ...groupData,
              groupAnchor: isGroupAnchor,
              lastDispatchedVersion: sentVersion,
              lastDispatchedAt: previousDispatch?.sentAt || null,
              lastDispatchedDriveFileId: previousDispatch?.driveFileId || null,
              fileUrl: `/applications/spoc/${item._id}/noc/pdf`,
              // Store shared historical versions on the anchor.
              ...(isGroupAnchor ? { revisionHistory } : {}),
            };

            if (noc) {
              // Do not delete historical or previously issued PDFs.
              Object.assign(noc, payload);

              await noc.save({
                session,
              });
            } else {
              [noc] = await NOC.create(
                [
                  {
                    ...payload,
                    application: item._id,
                    student: item.student._id,
                    organisation,
                    status: "generated",
                  },
                ],
                {
                  session,
                },
              );
            }

            // Previously dispatched students also require
            // the revised NOC to be approved by Admin.
            const updateResult = await StudentApplication.updateOne(
              {
                _id: item._id,
                status: {
                  $in: eligibleStatuses,
                },
              },
              {
                $set: {
                  status: PENDING_ADMIN_STATUS,
                  noc: noc._id,
                  nocGeneratedAt: generatedAt,
                  // Keep the previous successful dispatch timestamp.
                  nocSentAt: previousDispatch?.sentAt || null,
                  nocVersion: groupVersion,
                  nocSentVersion: sentVersion,
                  nocRevisionPending:
                    sentVersion > 0 && sentVersion < groupVersion,
                },
              },
              {
                session,
                runValidators: true,
              },
            );

            if (!updateResult.matchedCount) {
              throw new APIERR(
                409,
                "Application status changed during NOC generation",
              );
            }

            if (String(item._id) === String(applicationId)) {
              result = noc;
            }
          }

          console.info(
            `NOC ${referenceNumber} version ${groupVersion} generated for ${matching.length} students`,
          );

          console.info(
            `Current NOC Google Drive file: ${savedFile.driveFileId}`,
          );

          console.info(
            `Previous organisation draft preserved: ${Boolean(previousDraft)}`,
          );
        });

        if (!result) {
          throw new APIERR(500, "NOC generation did not return a record");
        }

        return result;
      } catch (error) {
        if (error.code !== 11000 || attempt === 3) {
          throw error;
        }

        console.warn(
          `Concurrent NOC generation detected. Retrying attempt ${attempt + 2}`,
        );
      } finally {
        await session.endSession();
      }
    }
  } finally {
    // Only clean up orphan uploads from failed transactions.
    // Historical PDFs remain preserved.
    await cleanupOrphanDriveFiles(savedDriveFileIds);
  }
};

export const generateNoc = async ({ applicationId, generatedBy }) => {
  validateObjectId(applicationId, "Invalid application ID");

  validateObjectId(generatedBy, "Invalid SPOC user ID");

  return generateGroupedNoc({
    applicationId,
    generatedBy,
    regenerate: false,
  });
};

export const generateBulkNoc = async ({ applicationIds, generatedBy }) => {
  if (!Array.isArray(applicationIds) || !applicationIds.length) {
    throw new APIERR(
      HTTP_STATUS.BAD_REQUEST,
      "applicationIds must be a non-empty array",
    );
  }

  validateObjectId(generatedBy, "Invalid SPOC user ID");

  const ids = [...new Set(applicationIds.map(String))];

  ids.forEach((id) => validateObjectId(id, `Invalid application ID: ${id}`));

  const groups = new Map();
  const skipped = [];

  for (const applicationId of ids) {
    try {
      const noc = await generateGroupedNoc({
        applicationId,
        generatedBy,
        regenerate: false,
      });

      const key = noc.groupKey || noc.referenceNumber;

      groups.set(key, noc);
    } catch (error) {
      skipped.push({
        applicationId,
        reason: error.message,
      });
    }
  }

  const result = [];

  for (const noc of groups.values()) {
    const nocs = await NOC.find(
      noc.groupKey
        ? {
            groupKey: noc.groupKey,
          }
        : {
            referenceNumber: noc.referenceNumber,
          },
    );

    result.push({
      referenceNumber: noc.referenceNumber,

      department: noc.department,

      organisation: noc.organisation,

      applicationIds: nocs.map((item) => String(item.application)),

      nocs,
    });
  }

  return {
    groups: result,
    skipped,
  };
};

export const regenerateNoc = async ({ applicationId, generatedBy }) => {
  validateObjectId(applicationId, "Invalid application ID");

  validateObjectId(generatedBy, "Invalid SPOC user ID");

  const noc = await NOC.findOne({
    application: applicationId,
  });

  if (!noc) {
    throw new APIERR(
      HTTP_STATUS.NOT_FOUND,
      "NOC has not been generated for this application",
    );
  }

  if (noc.status === "revoked") {
    throw new APIERR(
      HTTP_STATUS.BAD_REQUEST,
      "Cannot regenerate a revoked NOC",
    );
  }

  return generateGroupedNoc({
    applicationId,
    generatedBy,
    regenerate: true,
  });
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
