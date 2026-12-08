import mongoose from "mongoose";
import { InternshipExperience } from "../../models/internshipExperience.models.js";
import { APIERR } from "../../utils/helper.utils.js";
import { downloadNocPdf } from "../../utils/nocStorage.utils.js";

const populateExperience = (query) =>
  query
    .populate({
      path: "student",
      select: "fullName rollNumber email department semester",
    })
    .populate({
      path: "application",
      select:
        "organisation designation semester tentativeStartDate tentativeEndDate modeOfInternship internshipType",
      populate: {
        path: "organisation",
        select: "organisationName organisationLocation organisationMail",
      },
    });

// Get all uploaded experience certificates
export const getSpocExperienceCertificates = async ({ department }) => {
  if (!department) {
    throw new APIERR(403, "SPOC department is not configured");
  }

  const experiences = await populateExperience(
    InternshipExperience.find({
      "experienceLetter.driveFileId": {
        $exists: true,
        $type: "string",
        $ne: "",
      },
    }),
  )
    .sort({
      submittedAt: -1,
      createdAt: -1,
    })
    .lean();

  return experiences
    .filter(
      (record) =>
        record.student &&
        record.application &&
        String(record.student.department).toUpperCase() ===
          String(department).toUpperCase(),
    )
    .map((record) => ({
      _id: record._id,
      student: record.student,
      application: record.application,
      organisation: record.application.organisation,
      experience: record.experience,
      skills: record.skills,
      rating: record.rating,
      status: record.status,
      submittedAt: record.submittedAt || record.createdAt,
      experienceLetter: {
        fileName: record.experienceLetter.fileName,
        fileSize: record.experienceLetter.fileSize,
        mimeType: record.experienceLetter.mimeType,
      },
      interviewCertificate: {
        fileName: record.interviewCertificate?.fileName,
        fileSize: record.interviewCertificate?.fileSize,
        mimeType: record.interviewCertificate?.mimeType,
      },
    }));
};

// Get a single experience certificate
export const getSpocExperienceCertificate = async ({
  certificateId,
  department,
}) => {
  if (!mongoose.Types.ObjectId.isValid(certificateId)) {
    throw new APIERR(400, "Invalid certificate ID");
  }

  if (!department) {
    throw new APIERR(403, "SPOC department is not configured");
  }

  const experience = await populateExperience(
    InternshipExperience.findById(certificateId),
  ).lean();

  if (!experience) {
    throw new APIERR(404, "Experience certificate not found");
  }

  if (
    !experience.student ||
    String(experience.student.department).toUpperCase() !==
      String(department).toUpperCase()
  ) {
    throw new APIERR(403, "You are not authorized to access this certificate");
  }

  if (!experience.experienceLetter?.driveFileId) {
    throw new APIERR(404, "Certificate PDF not found");
  }

  return experience;
};

// Retrieve certificate PDF from Google Drive
export const getSpocExperienceCertificatePdf = async ({
  certificateId,
  department,
}) => {
  const experience = await getSpocExperienceCertificate({
    certificateId,
    department,
  });

  const letter = experience.experienceLetter;
  const pdfBuffer = await downloadNocPdf(letter.driveFileId);

  if (
    !Buffer.isBuffer(pdfBuffer) ||
    !pdfBuffer.length ||
    pdfBuffer.subarray(0, 5).toString() !== "%PDF-"
  ) {
    throw new APIERR(500, "Invalid experience certificate PDF");
  }

  return {
    pdfBuffer,
    fileName: letter.fileName || "Experience-Certificate.pdf",
  };
};

export const getSpocInterviewCertificatePdf = async ({
  certificateId,
  department,
}) => {
  if (!mongoose.Types.ObjectId.isValid(certificateId)) {
    throw new APIERR(400, "Invalid certificate ID");
  }
  if (!department) {
    throw new APIERR(403, "SPOC department is not configured");
  }
  const experience = await populateExperience(
    InternshipExperience.findById(certificateId),
  ).lean();
  if (!experience) throw new APIERR(404, "Experience certificate not found");
  if (
    !experience.student ||
    String(experience.student.department).toUpperCase() !==
      String(department).toUpperCase()
  ) {
    throw new APIERR(403, "You are not authorized to access this certificate");
  }
  const certificate = experience.interviewCertificate;
  if (!certificate?.driveFileId) {
    throw new APIERR(404, "Interview experience certificate PDF not found");
  }
  const pdfBuffer = await downloadNocPdf(certificate.driveFileId);
  if (
    !Buffer.isBuffer(pdfBuffer) ||
    !pdfBuffer.length ||
    pdfBuffer.subarray(0, 5).toString() !== "%PDF-"
  ) {
    throw new APIERR(500, "Invalid interview experience certificate PDF");
  }
  return {
    pdfBuffer,
    fileName: certificate.fileName || "Interview-Experience-Certificate.pdf",
  };
};
