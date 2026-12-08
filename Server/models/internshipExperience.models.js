import mongoose from "mongoose";

const internshipExperienceSchema = new mongoose.Schema(
  {
    application: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "StudentApplication",
      required: true,
      unique: true,
    },
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Student",
      required: true,
      index: true,
    },
    experience: {
      type: String,
      required: true,
      trim: true,
      minlength: 20,
      maxlength: 3000,
    },
    skills: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
      validate: {
        validator: Number.isInteger,
        message: "Rating must be an integer",
      },
    },
    status: {
      type: String,
      enum: ["uploading", "submitted"],
      default: "uploading",
      index: true,
    },
    experienceLetter: {
      driveFileId: {
        type: String,
        default: null,
      },
      fileName: {
        type: String,
        default: null,
      },
      fileSize: {
        type: Number,
        default: null,
      },
      mimeType: {
        type: String,
        default: "application/pdf",
      },
    },
    interviewCertificate: {
      driveFileId: { type: String, default: null },
      fileName: { type: String, default: null },
      fileSize: { type: Number, default: null },
      mimeType: { type: String, default: "application/pdf" },
    },
    experienceDriveFileId: {
      type: String,
      default: null,
    },
    submittedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

export const InternshipExperience = mongoose.model(
  "InternshipExperience",
  internshipExperienceSchema,
);
