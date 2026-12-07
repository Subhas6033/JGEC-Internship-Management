import mongoose from "mongoose";
import { StudentApplication } from "../../models/studentApplication.models.js";
import { InternshipExperience } from "../../models/internshipExperience.models.js";
import { APIERR, APIRES, asyncHandler } from "../../utils/helper.utils.js";

import {
  uploadExperienceFile,
  deleteExperienceFile,
} from "../../utils/internshipExperienceStorage.utils.js";

const ELIGIBLE_STATUS = "noc_generated";

const MAX_FILE_SIZE = 5 * 1024 * 1024;

// Get today's date in IST
const getTodayIST = () => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const dateParts = Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  );

  return new Date(
    `${dateParts.year}-${dateParts.month}-${dateParts.day}T00:00:00+05:30`,
  );
};

// Find eligible completed internships
const getEligibilityFilter = (studentId) => ({
  student: studentId,

  status: ELIGIBLE_STATUS,

  tentativeEndDate: {
    $lt: getTodayIST(),
  },
});

// Get pending internship experiences
export const getPendingExperiences = asyncHandler(async (req, res) => {
  const studentId = req.user._id;

  const existingExperiences = await InternshipExperience.find({
    student: studentId,

    status: {
      $in: ["uploading", "submitted"],
    },
  })
    .select("application")
    .lean();

  const submittedApplicationIds = existingExperiences.map(
    (item) => item.application,
  );

  const applications = await StudentApplication.find({
    ...getEligibilityFilter(studentId),

    _id: {
      $nin: submittedApplicationIds,
    },
  })
    .select("designation organisation tentativeStartDate tentativeEndDate")
    .populate("organisation", "organisationName")
    .sort({
      tentativeEndDate: 1,
      _id: 1,
    })
    .lean();

  return res
    .status(200)
    .json(
      new APIRES(
        200,
        applications,
        "Pending internship experiences fetched successfully",
      ),
    );
});

// Submit internship experience
export const submitInternshipExperience = asyncHandler(async (req, res) => {
  const studentId = req.user._id;

  const { applicationId } = req.params;

  // Validate application ID
  if (!mongoose.isObjectIdOrHexString(applicationId)) {
    throw new APIERR(400, "Invalid application ID");
  }

  // Verify application ownership
  const application = await StudentApplication.findOne({
    _id: applicationId,
    student: studentId,
  }).lean();

  if (!application) {
    throw new APIERR(404, "Application not found");
  }

  // Verify application eligibility
  if (application.status !== ELIGIBLE_STATUS) {
    throw new APIERR(
      400,
      "This application is not eligible for internship completion",
    );
  }

  // Verify internship completion date
  if (
    !application.tentativeEndDate ||
    application.tentativeEndDate >= getTodayIST()
  ) {
    throw new APIERR(400, "Your internship has not ended yet");
  }

  // Extract submitted feedback
  const experience =
    typeof req.body?.experience === "string" ? req.body.experience.trim() : "";

  const skills =
    typeof req.body?.skills === "string" ? req.body.skills.trim() : "";

  const rating = Number(req.body?.rating);

  // Validate internship experience
  if (experience.length < 20 || experience.length > 3000) {
    throw new APIERR(
      400,
      "Internship experience must contain between 20 and 3000 characters",
    );
  }

  // Validate skills
  if (!skills || skills.length > 500) {
    throw new APIERR(400, "Please provide valid internship skills");
  }

  // Validate rating
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new APIERR(400, "Rating must be between 1 and 5");
  }

  const file = req.file;

  // Validate uploaded certificate
  if (!file) {
    throw new APIERR(400, "Experience letter is required");
  }

  if (
    file.mimetype !== "application/pdf" ||
    !Buffer.isBuffer(file.buffer) ||
    !file.buffer.length ||
    file.buffer.subarray(0, 5).toString("ascii") !== "%PDF-"
  ) {
    throw new APIERR(400, "Please upload a valid PDF experience letter");
  }

  if (file.size > MAX_FILE_SIZE || file.buffer.length > MAX_FILE_SIZE) {
    throw new APIERR(413, "Experience letter must not exceed 5 MB");
  }

  let record;

  // Reserve an experience submission record
  try {
    record = await InternshipExperience.create({
      application: applicationId,
      student: studentId,
      experience,
      skills,
      rating,
      status: "uploading",
    });
  } catch (error) {
    if (error.code === 11000) {
      throw new APIERR(
        409,
        "Experience already submitted or currently being uploaded",
      );
    }

    throw error;
  }

  const uploadedFileIds = [];

  try {
    // Upload the original experience certificate
    const experienceLetter = await uploadExperienceFile({
      applicationId,
      buffer: file.buffer,
      mimeType: "application/pdf",
      suffix: "experience-letter.pdf",
    });

    if (!experienceLetter?.driveFileId) {
      throw new Error(
        "Experience certificate upload did not return a Google Drive file ID",
      );
    }

    uploadedFileIds.push(experienceLetter.driveFileId);

    record.experienceLetter = {
      driveFileId: experienceLetter.driveFileId,

      fileName:
        experienceLetter.fileName ||
        file.originalname ||
        "experience-letter.pdf",

      fileSize: experienceLetter.fileSize ?? file.buffer.length,

      mimeType: "application/pdf",
    };

    await record.save();

    console.info(
      "Experience certificate uploaded successfully:",
      experienceLetter.driveFileId,
    );

    const submittedAt = new Date();

    // Prepare internship experience report
    const experienceReport = {
      applicationId: String(applicationId),

      student: String(studentId),

      organisation: String(application.organisation),

      designation: application.designation,

      tentativeStartDate: application.tentativeStartDate,

      tentativeEndDate: application.tentativeEndDate,

      experience,
      skills,
      rating,

      experienceLetter: {
        driveFileId: experienceLetter.driveFileId,

        fileName: record.experienceLetter.fileName,

        fileSize: record.experienceLetter.fileSize,

        mimeType: "application/pdf",
      },

      submittedAt: submittedAt.toISOString(),
    };

    // Convert the experience report into a JSON buffer
    const reportBuffer = Buffer.from(
      JSON.stringify(experienceReport, null, 2),
      "utf-8",
    );

    // Upload the experience report to Google Drive
    const reportFile = await uploadExperienceFile({
      applicationId,

      buffer: reportBuffer,

      mimeType: "application/json",

      suffix: "experience-report.json",
    });

    if (!reportFile?.driveFileId) {
      throw new Error(
        "Experience report upload did not return a Google Drive file ID",
      );
    }

    uploadedFileIds.push(reportFile.driveFileId);

    console.info(
      "Experience report uploaded successfully:",
      reportFile.driveFileId,
    );

    // Store the JSON report file ID
    record.experienceDriveFileId = reportFile.driveFileId;

    // Mark the submission as completed
    record.status = "submitted";

    record.submittedAt = submittedAt;

    await record.save();

    console.info(
      "Internship experience submitted successfully:",
      String(record._id),
    );
  } catch (error) {
    console.error("Internship experience upload failed:", error.message);

    // Verify whether the final database write succeeded
    const currentRecord = await InternshipExperience.findById(
      record._id,
    ).lean();

    if (currentRecord?.status === "submitted") {
      return res.status(200).json(
        new APIRES(
          200,
          {
            applicationId,
            submittedAt: currentRecord.submittedAt,
          },
          "Internship experience submitted successfully",
        ),
      );
    }

    // Delete files uploaded by the failed submission
    const cleanupResults = await Promise.allSettled(
      [...new Set(uploadedFileIds)].map((driveFileId) =>
        deleteExperienceFile(driveFileId),
      ),
    );

    const cleanupSuccessful = cleanupResults.every(
      (result) => result.status === "fulfilled",
    );

    if (cleanupSuccessful) {
      await InternshipExperience.deleteOne({
        _id: record._id,
        status: "uploading",
      });

      console.info(
        "Incomplete internship experience record removed:",
        String(record._id),
      );
    } else {
      console.error(
        "Internship experience cleanup required:",
        String(record._id),
        uploadedFileIds,
      );
    }

    throw new APIERR(
      503,
      "Unable to save internship experience. Please try again or contact portal support.",
    );
  }

  return res.status(201).json(
    new APIRES(
      201,
      {
        applicationId,

        experienceId: record._id,

        submittedAt: record.submittedAt,
      },
      "Internship experience submitted successfully",
    ),
  );
});
