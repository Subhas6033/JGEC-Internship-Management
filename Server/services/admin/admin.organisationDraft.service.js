import mongoose from "mongoose";
import { readFile } from "node:fs/promises";
import { StudentApplication } from "../../models/studentApplication.models.js";
import { NOC } from "../../models/noc.models.js";
import { SPOC } from "../../models/spoc.models.js";
import { downloadNocPdf } from "../../utils/nocStorage.utils.js";
import { createSpocGmailDraft } from "../../utils/Mail/gmailDraft.utils.js";
import { organisationNocMailTemplate } from "../../template/organisationNoc.template.js";
import { APIERR } from "../../utils/helper.utils.js";

const SENT_STATUS = "noc_generated";

// Prevent duplicate draft creation in this server process
const activeDrafts = new Set();

const normalizeEmail = (email) =>
  String(email || "")
    .trim()
    .toLowerCase();

const firstValue = (...values) =>
  values.find((value) => value !== undefined && value !== null && value !== "");

const idOf = (value) => value?._id || value || null;

const dateKey = (value) => {
  const date = new Date(value);

  if (!value || Number.isNaN(date.getTime())) {
    return "";
  }

  return date.toISOString();
};

// Retrieve the original generated PDF
const getPdfBuffer = async (noc) => {
  let buffer;

  if (noc.storageProvider === "google_drive") {
    buffer = await downloadNocPdf(noc.driveFileId || noc.filePath);
  } else if (noc.storageProvider === "local") {
    buffer = await readFile(noc.filePath);
  } else {
    throw new APIERR(400, "Unsupported NOC storage provider");
  }

  if (
    !Buffer.isBuffer(buffer) ||
    !buffer.length ||
    buffer.subarray(0, 5).toString() !== "%PDF-"
  ) {
    throw new APIERR(500, "Invalid NOC PDF");
  }

  return buffer;
};

// Find all NOCs sharing the same stored PDF
const getNocGroup = async (noc) => {
  if (noc.storageProvider === "google_drive" && noc.driveFileId) {
    return NOC.find({
      storageProvider: "google_drive",
      driveFileId: noc.driveFileId,
    })
      .sort({ _id: 1 })
      .lean();
  }

  if (noc.storageProvider === "local" && noc.filePath) {
    return NOC.find({
      storageProvider: "local",
      filePath: noc.filePath,
    })
      .sort({ _id: 1 })
      .lean();
  }

  return [noc];
};

/**
 * Create an organisation email draft after Admin
 * has successfully dispatched the student NOC email.
 */
export const createOrganisationNocDraft = async ({ applicationId }) => {
  if (!mongoose.Types.ObjectId.isValid(applicationId)) {
    throw new APIERR(400, "Invalid application ID");
  }

  // Find existing generated NOC
  const noc = await NOC.findOne({
    application: applicationId,
  }).lean();

  if (!noc) {
    throw new APIERR(404, "NOC record not found");
  }

  if (noc.status !== "generated") {
    throw new APIERR(400, "NOC is not available for draft creation");
  }

  const groupKey = [
    noc.storageProvider,
    noc.driveFileId || noc.filePath || String(noc._id),
  ].join(":");

  if (activeDrafts.has(groupKey)) {
    return {
      status: "pending",
      message: "Draft creation is already in progress",
    };
  }

  activeDrafts.add(groupKey);

  let groupNocIds = [];

  try {
    // Load all NOCs sharing this PDF
    const groupNocs = await getNocGroup(noc);

    groupNocIds = groupNocs.map((record) => record._id);

    // Prevent mismatched NOC records
    const invalidGroup = groupNocs.some(
      (record) =>
        record.status !== "generated" ||
        record.referenceNumber !== noc.referenceNumber ||
        String(record.organisation) !== String(noc.organisation),
    );

    if (invalidGroup) {
      throw new APIERR(409, "Shared NOC group contains invalid records");
    }

    // Check whether draft already exists
    const existingDraft = groupNocs.find(
      (record) =>
        record.organisationDraftStatus === "created" &&
        record.organisationDraftId,
    );

    if (existingDraft) {
      // Repair draft metadata on other group records
      await NOC.updateMany(
        {
          _id: { $in: groupNocIds },
        },
        {
          $set: {
            organisationDraftId: existingDraft.organisationDraftId,
            organisationDraftMailbox: existingDraft.organisationDraftMailbox,
            organisationDraftStatus: "created",
            organisationDraftCreatedAt:
              existingDraft.organisationDraftCreatedAt,
            organisationDraftError: null,
          },
        },
      );

      return {
        status: "created",
        alreadyExists: true,
        draftId: existingDraft.organisationDraftId,
        mailbox: existingDraft.organisationDraftMailbox,
      };
    }

    // Fetch all applications covered by the NOC
    const applicationIds = groupNocs.map((record) => record.application);

    const applications = await StudentApplication.find({
      _id: { $in: applicationIds },
    })
      .populate("student")
      .populate("organisation")
      .lean();

    if (applications.length !== applicationIds.length) {
      throw new APIERR(404, "Some NOC applications could not be found");
    }

    // Wait for every student in the NOC group
    // to complete admin approval and dispatch.
    const pendingApplications = applications.filter(
      (application) =>
        application.status !== SENT_STATUS || !application.nocSentAt,
    );

    if (pendingApplications.length) {
      return {
        status: "pending",
        message:
          "Waiting for Admin approval of all students covered by this NOC",
        pendingCount: pendingApplications.length,
      };
    }

    const primary = applications[0];
    const organisation = primary.organisation;

    if (!organisation) {
      throw new APIERR(404, "Organisation record not found");
    }

    // Validate application and NOC relationships
    const nocMap = new Map(
      groupNocs.map((record) => [String(record.application), record]),
    );

    for (const application of applications) {
      const matchingNoc = nocMap.get(String(application._id));

      if (
        !application.student ||
        !application.organisation ||
        !matchingNoc ||
        String(application.student._id) !== String(matchingNoc.student) ||
        String(application.organisation._id) !==
          String(matchingNoc.organisation) ||
        String(idOf(application.noc)) !== String(matchingNoc._id)
      ) {
        throw new APIERR(409, "Application and NOC records do not match");
      }
    }

    // The supplied template contains one common
    // department, semester and internship period.
    // Do not combine students with different details.
    const inconsistentApplications = applications.some(
      (application) =>
        String(application.student?.department || "").toUpperCase() !==
          String(primary.student?.department || "").toUpperCase() ||
        Number(application.semester) !== Number(primary.semester) ||
        dateKey(application.tentativeStartDate) !==
          dateKey(primary.tentativeStartDate) ||
        dateKey(application.tentativeEndDate) !==
          dateKey(primary.tentativeEndDate) ||
        String(idOf(application.spocReviewedBy)) !==
          String(idOf(primary.spocReviewedBy)),
    );

    if (inconsistentApplications) {
      throw new APIERR(
        409,
        "NOC group contains different internship details or SPOC reviewers. Review the group before creating the organisation draft.",
      );
    }

    // Resolve the concerned SPOC
    const spocId = idOf(primary.spocReviewedBy);
    const spoc = spocId ? await SPOC.findById(spocId).lean() : null;

    if (!spoc) {
      throw new APIERR(404, "SPOC reviewer not found");
    }

    const spocEmail = normalizeEmail(spoc.email);

    if (!spocEmail) {
      throw new APIERR(400, "SPOC email not found");
    }

    const spocName = firstValue(spoc.fullName, spoc.name);

    if (!spocName) {
      throw new APIERR(400, "SPOC name not found");
    }

    const spocMobile = firstValue(
      spoc.mobileNumber,
      spoc.mobile,
      spoc.phone,
      spoc.contactNumber,
    );

    // Resolve organisation's official email
    const organisationEmail = normalizeEmail(
      firstValue(
        organisation.organisationEmail,
        organisation.email,
        organisation.contactEmail,
        organisation.emailId,
      ),
    );

    const organisationName = firstValue(
      organisation.organisationName,
      organisation.name,
    );

    if (!organisationName) {
      throw new APIERR(400, "Organisation name not found");
    }

    // Collect student details for the email table
    const students = applications
      .map((application) => ({
        fullName: firstValue(
          application.student?.fullName,
          application.student?.name,
        ),
        rollNumber: application.student?.rollNumber,
        email: firstValue(
          application.student?.email,
          application.student?.emailId,
        ),
        mobileNumber: firstValue(
          application.student?.mobileNumber,
          application.student?.mobile,
          application.student?.phone,
          application.student?.contactNumber,
        ),
      }))
      .sort((a, b) =>
        String(a.rollNumber || "").localeCompare(String(b.rollNumber || "")),
      );

    const semester = Number(primary.semester || primary.student?.semester);

    if (!Number.isInteger(semester) || semester < 1 || semester > 8) {
      throw new APIERR(400, "Invalid student semester");
    }

    if (
      !dateKey(primary.tentativeStartDate) ||
      !dateKey(primary.tentativeEndDate)
    ) {
      throw new APIERR(400, "Internship dates are required");
    }

    // Download the exact approved NOC
    const pdfBuffer = await getPdfBuffer(noc);
    const fileName =
      noc.fileName ||
      `NOC_${noc.referenceNumber.replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf`;

    // Generate dynamic email subject and body
    const template = organisationNocMailTemplate({
      organisationName,
      department: noc.department || primary.student.department,
      semester,
      startDate: primary.tentativeStartDate,
      endDate: primary.tentativeEndDate,
      referenceNumber: noc.referenceNumber,
      generatedAt: noc.generatedAt,
      fileName,
      students,
      spocName,
      spocEmail,
      spocMobile,
    });

    // SAVE AS DRAFT ONLY
    const draft = await createSpocGmailDraft({
      spocEmail,
      spocName,

      // If missing, leave To field blank.
      // SPOC can fill it before sending.
      to: organisationEmail || undefined,
      subject: template.subject,
      html: template.html,
      text: template.text,
      fileName,
      pdfBuffer,
    });

    // Save the draft ID on every NOC in the group
    await NOC.updateMany(
      {
        _id: { $in: groupNocIds },
      },
      {
        $set: {
          organisationDraftId: draft.draftId,
          organisationDraftMailbox: draft.mailbox,
          organisationDraftStatus: "created",
          organisationDraftCreatedAt: draft.createdAt,
          organisationDraftError: null,
        },
      },
    );

    return {
      status: "created",
      draftId: draft.draftId,
      mailbox: draft.mailbox,
      referenceNumber: noc.referenceNumber,
      studentCount: students.length,
      recipientConfigured: Boolean(organisationEmail),
      message: "Organisation NOC email saved in SPOC Gmail Drafts",
    };
  } catch (error) {
    console.error(
      `Organisation draft creation failed for NOC ${noc.referenceNumber}:`,
      error.message,
    );

    // Do not overwrite an already-created draft
    if (groupNocIds.length) {
      try {
        await NOC.updateMany(
          {
            _id: { $in: groupNocIds },
            organisationDraftStatus: {
              $ne: "created",
            },
          },
          {
            $set: {
              organisationDraftStatus: "failed",
              organisationDraftError: String(error.message).slice(0, 500),
            },
          },
        );
      } catch (updateError) {
        console.error("Unable to record draft failure:", updateError.message);
      }
    }

    throw error;
  } finally {
    activeDrafts.delete(groupKey);
  }
};
