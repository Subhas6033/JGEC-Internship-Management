import mongoose from "mongoose";
import { readFile } from "node:fs/promises";
import { StudentApplication } from "../../models/studentApplication.models.js";
import { NOC } from "../../models/noc.models.js";
import { SPOC } from "../../models/spoc.models.js";
import { downloadNocPdf } from "../../utils/nocStorage.utils.js";
import { createSpocGmailDraft } from "../../utils/Mail/gmailDraft.utils.js";
import { organisationNocMailTemplate } from "../../template/organisationNoc.template.js";
import {
  acquireNocDispatchLock,
  releaseNocDispatchLock,
} from "../../utils/nocDispatchLock.utils.js";
import { APIERR } from "../../utils/helper.utils.js";

const SENT_STATUS = "noc_generated";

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

  return date.toISOString().slice(0, 10);
};

const getNocVersion = (noc) => Math.max(1, Number(noc?.groupVersion || 0));

const getSentVersion = (application, noc) => {
  const explicitVersion =
    Number(application.nocSentVersion || 0) ||
    Number(noc.lastDispatchedVersion || 0);

  if (explicitVersion > 0) {
    return explicitVersion;
  }

  if (application.status === SENT_STATUS && application.nocSentAt) {
    return getNocVersion(noc);
  }

  return 0;
};

// Retrieve the approved PDF.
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

// Group by permanent NOC group key, not the changing Drive file ID.
const getNocGroup = async (noc) => {
  if (noc.groupKey) {
    return NOC.find({
      groupKey: noc.groupKey,
    })
      .sort({
        groupAnchor: -1,
        _id: 1,
      })
      .lean();
  }

  // Legacy Google Drive compatibility.
  if (noc.storageProvider === "google_drive" && noc.driveFileId) {
    return NOC.find({
      storageProvider: "google_drive",
      driveFileId: noc.driveFileId,
    })
      .sort({ _id: 1 })
      .lean();
  }

  // Legacy local storage compatibility.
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

export const createOrganisationNocDraft = async ({
  applicationId,
  dispatchLock = null,
}) => {
  if (!mongoose.Types.ObjectId.isValid(applicationId)) {
    throw new APIERR(400, "Invalid application ID");
  }

  const initialNoc = await NOC.findOne({
    application: applicationId,
  }).lean();

  if (!initialNoc) {
    throw new APIERR(404, "NOC record not found");
  }

  const groupKey =
    initialNoc.groupKey ||
    [
      initialNoc.storageProvider,
      initialNoc.driveFileId || initialNoc.filePath || String(initialNoc._id),
    ].join(":");

  if (activeDrafts.has(groupKey)) {
    return {
      status: "pending",

      message: "Draft creation or update is already in progress",
    };
  }

  activeDrafts.add(groupKey);

  let ownLock = null;
  let groupNocIds = [];
  let version = null;

  try {
    if (dispatchLock) {
      const validLock = await NOC.exists({
        _id: dispatchLock.nocId,
        dispatchToken: dispatchLock.token,
        dispatchInProgress: true,

        ...(initialNoc.groupKey
          ? {
              groupKey: initialNoc.groupKey,
              groupAnchor: true,
            }
          : {
              _id: initialNoc._id,
              groupKey: null,
            }),
      });

      if (!validLock) {
        throw new APIERR(409, "Invalid NOC group dispatch lock");
      }
    } else {
      ownLock = await acquireNocDispatchLock(initialNoc);
    }

    const noc = await NOC.findOne({
      application: applicationId,
    }).lean();

    if (!noc || noc.status !== "generated") {
      throw new APIERR(400, "NOC is not available for draft creation");
    }

    version = getNocVersion(noc);

    const groupNocs = await getNocGroup(noc);

    groupNocIds = groupNocs.map((record) => record._id);

    if (
      groupNocs.some(
        (record) =>
          record.status !== "generated" ||
          record.referenceNumber !== noc.referenceNumber ||
          String(record.organisation) !== String(noc.organisation) ||
          getNocVersion(record) !== version ||
          record.driveFileId !== noc.driveFileId ||
          record.filePath !== noc.filePath,
      )
    ) {
      throw new APIERR(409, "Shared NOC group contains inconsistent records");
    }

    const applicationIds = groupNocs.map((record) => record.application);

    const applications = await StudentApplication.find({
      _id: {
        $in: applicationIds,
      },
    })
      .populate("student")
      .populate("organisation")
      .lean();

    if (applications.length !== applicationIds.length) {
      throw new APIERR(404, "Some NOC applications could not be found");
    }

    const nocMap = new Map(
      groupNocs.map((record) => [String(record.application), record]),
    );

    // Wait until every student has received the current revision.
    const pendingApplications = applications.filter((application) => {
      const record = nocMap.get(String(application._id));

      return (
        !record ||
        application.status !== SENT_STATUS ||
        !application.nocSentAt ||
        getSentVersion(application, record) !== version
      );
    });

    if (pendingApplications.length) {
      return {
        status: "pending",

        version,

        pendingCount: pendingApplications.length,

        message:
          "Waiting for Admin approval and dispatch of the latest NOC version to all students",
      };
    }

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

    // Use the original group anchor as the primary application.
    const anchor =
      groupNocs.find((record) => record.groupAnchor) || groupNocs[0];

    const primary =
      applications.find(
        (application) => String(application._id) === String(anchor.application),
      ) || applications[0];

    const organisation = primary.organisation;

    if (!organisation) {
      throw new APIERR(404, "Organisation record not found");
    }

    // Preserve department and internship date consistency.
    const inconsistentApplications = applications.some(
      (application) =>
        String(application.student?.department || "")
          .trim()
          .toUpperCase() !==
          String(primary.student?.department || "")
            .trim()
            .toUpperCase() ||
        dateKey(application.tentativeStartDate) !==
          dateKey(primary.tentativeStartDate) ||
        dateKey(application.tentativeEndDate) !==
          dateKey(primary.tentativeEndDate),
    );

    if (inconsistentApplications) {
      throw new APIERR(409, "NOC group contains different internship details");
    }

    // Reuse the existing draft even if its version is older.
    const existingDrafts = groupNocs.filter(
      (record) => record.organisationDraftId,
    );

    const distinctDrafts = new Set(
      existingDrafts.map(
        (record) =>
          `${record.organisationDraftMailbox}:${record.organisationDraftId}`,
      ),
    );

    if (distinctDrafts.size > 1) {
      throw new APIERR(
        409,
        "Multiple existing drafts found for this NOC group",
      );
    }

    const existingDraft = existingDrafts[0] || null;

    if (
      existingDraft &&
      existingDraft.organisationDraftStatus === "created" &&
      Number(existingDraft.organisationDraftVersion || 0) === version
    ) {
      return {
        status: "created",

        alreadyExists: true,

        draftId: existingDraft.organisationDraftId,

        mailbox: existingDraft.organisationDraftMailbox,

        version,
      };
    }

    // Resolve the original concerned SPOC.
    const spocId = idOf(primary.spocReviewedBy);

    const spoc = spocId ? await SPOC.findById(spocId).lean() : null;

    if (!spoc) {
      throw new APIERR(404, "SPOC reviewer not found");
    }

    const spocEmail = normalizeEmail(spoc.email);

    if (!spocEmail) {
      throw new APIERR(400, "SPOC email not found");
    }

    if (
      existingDraft?.organisationDraftMailbox &&
      normalizeEmail(existingDraft.organisationDraftMailbox) !== spocEmail
    ) {
      throw new APIERR(
        409,
        "Existing organisation draft belongs to another SPOC mailbox",
      );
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

        semester: Number(application.semester || application.student?.semester),
      }))
      .sort((a, b) =>
        String(a.rollNumber || "").localeCompare(String(b.rollNumber || "")),
      );

    if (
      students.some(
        (student) =>
          !Number.isInteger(student.semester) ||
          student.semester < 1 ||
          student.semester > 8,
      )
    ) {
      throw new APIERR(400, "Invalid student semester");
    }

    const semester = Number(primary.semester || primary.student?.semester);

    const mixedAcademicDetails =
      new Set(students.map((student) => student.semester)).size > 1;

    if (
      !dateKey(primary.tentativeStartDate) ||
      !dateKey(primary.tentativeEndDate)
    ) {
      throw new APIERR(400, "Internship dates are required");
    }

    // Retrieve the exact latest approved PDF.
    const pdfBuffer = await getPdfBuffer(noc);

    const fileName =
      noc.fileName ||
      `NOC_${noc.referenceNumber.replace(
        /[^a-zA-Z0-9_-]/g,
        "_",
      )}_V${version}.pdf`;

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
      version,
      mixedAcademicDetails,
    });

    // Create or update the organisation draft.
    const draft = await createSpocGmailDraft({
      spocEmail,
      spocName,
      to: organisationEmail || undefined,
      subject: template.subject,
      html: template.html,
      text: template.text,
      fileName,
      pdfBuffer,
      existingDraftId: existingDraft?.organisationDraftId || null,
      existingDraftMailbox: existingDraft?.organisationDraftMailbox || null,
    });

    const createdAt =
      draft.action === "updated"
        ? existingDraft?.organisationDraftCreatedAt || new Date()
        : draft.createdAt || new Date();

    await NOC.updateMany(
      {
        _id: {
          $in: groupNocIds,
        },
      },
      {
        $set: {
          organisationDraftId: draft.draftId,
          organisationDraftMailbox: draft.mailbox,
          organisationDraftStatus: "created",
          organisationDraftCreatedAt: createdAt,
          organisationDraftUpdatedAt: draft.updatedAt || new Date(),
          organisationDraftVersion: version,
          organisationDraftError: null,
        },
      },
    );

    console.info(
      `Organisation NOC draft ${draft.action}: ${noc.referenceNumber} V${version}`,
    );

    return {
      status: "created",
      action: draft.action,
      draftId: draft.draftId,
      mailbox: draft.mailbox,
      referenceNumber: noc.referenceNumber,
      version,
      studentCount: students.length,
      recipientConfigured: Boolean(organisationEmail),
      message:
        draft.action === "updated"
          ? "Existing organisation Gmail draft updated with the latest NOC"
          : "Organisation NOC email saved in SPOC Gmail Drafts",
    };
  } catch (error) {
    console.error(
      `Organisation NOC draft operation failed for ${initialNoc.referenceNumber}:`,
      error.message,
    );

    if (groupNocIds.length) {
      try {
        await NOC.updateMany(
          {
            _id: {
              $in: groupNocIds,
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
    if (ownLock) {
      await releaseNocDispatchLock(ownLock);
    }

    activeDrafts.delete(groupKey);
  }
};
