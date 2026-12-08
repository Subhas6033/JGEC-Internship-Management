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

// Find eligible completed internships
const getEligibilityFilter = (studentId) => ({
  student: studentId,

  status: ELIGIBLE_STATUS,

  tentativeEndDate: {
    // Compare against the current instant: stored date values may have a
    // non-midnight time component and should become eligible once passed.
    $lt: new Date(),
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
  })
    .populate("student", "fullName department")
    .lean();

  if (!application) {
    throw new APIERR(404, "Application not found");
  }

  if (req.body?.guidelineAcknowledged !== "true") {
    throw new APIERR(400, "Please open and review the certificate guidelines");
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
    application.tentativeEndDate >= new Date()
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

  const file = req.files?.experienceLetter?.[0];
  const interviewCertificate = req.files?.interviewCertificate?.[0];

  // Validate uploaded certificate
  if (!file) {
    throw new APIERR(400, "Experience letter is required");
  }

  if (!interviewCertificate) {
    throw new APIERR(400, "Interview experience certificate is required");
  }

  for (const [label, uploadedFile] of [
    ["experience letter", file],
    ["interview experience certificate", interviewCertificate],
  ]) {
    if (
      uploadedFile.mimetype !== "application/pdf" ||
      !Buffer.isBuffer(uploadedFile.buffer) ||
      !uploadedFile.buffer.length ||
      uploadedFile.buffer.subarray(0, 5).toString("ascii") !== "%PDF-"
    ) {
      throw new APIERR(400, `Please upload a valid PDF ${label}`);
    }

    if (
      uploadedFile.size > MAX_FILE_SIZE ||
      uploadedFile.buffer.length > MAX_FILE_SIZE
    ) {
      throw new APIERR(413, `${label} must not exceed 5 MB`);
    }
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
  const driveFolderDetails = {
    department: application.student?.department,
    studentName: application.student?.fullName,
  };
  if (!driveFolderDetails.department || !driveFolderDetails.studentName) {
    await InternshipExperience.deleteOne({ _id: record._id, status: "uploading" });
    throw new APIERR(400, "Student department and name are required for file storage");
  }

  try {
    // Upload the original experience certificate
    const experienceLetter = await uploadExperienceFile({
      applicationId,
      ...driveFolderDetails,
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

    const interviewCertificateFile = await uploadExperienceFile({
      applicationId,
      ...driveFolderDetails,
      buffer: interviewCertificate.buffer,
      mimeType: "application/pdf",
      suffix: "interview-experience-certificate.pdf",
    });

    if (!interviewCertificateFile?.driveFileId) {
      throw new Error(
        "Interview experience certificate upload did not return a Google Drive file ID",
      );
    }

    uploadedFileIds.push(interviewCertificateFile.driveFileId);
    record.interviewCertificate = {
      driveFileId: interviewCertificateFile.driveFileId,
      fileName:
        interviewCertificateFile.fileName ||
        interviewCertificate.originalname ||
        "interview-experience-certificate.pdf",
      fileSize: interviewCertificateFile.fileSize ?? interviewCertificate.buffer.length,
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

      interviewCertificate: {
        driveFileId: interviewCertificateFile.driveFileId,
        fileName: record.interviewCertificate.fileName,
        fileSize: record.interviewCertificate.fileSize,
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
      ...driveFolderDetails,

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
