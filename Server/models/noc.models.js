import mongoose from "mongoose";

const nocRevisionSchema = new mongoose.Schema(
  {
    version: {
      type: Number,
      required: true,
      min: 1,
    },
    referenceNumber: {
      type: String,
      required: true,
    },
    driveFileId: {
      type: String,
      required: true,
    },
    fileName: {
      type: String,
      required: true,
    },
    generatedAt: {
      type: Date,
      required: true,
    },
    applicationIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "StudentApplication",
      },
    ],
  },
  {
    _id: false,
  },
);

const nocSchema = new mongoose.Schema(
  {
    application: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "StudentApplication",
      required: true,
      unique: true,
      index: true,
    },
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Student",
      required: true,
      index: true,
    },
    organisation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Organisation",
      required: true,
      index: true,
    },
    referenceNumber: {
      type: String,
      required: true,
      index: true,
      uppercase: true,
      trim: true,
    },
    generatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    generatedAt: {
      type: Date,
      default: Date.now,
    },
    academicYear: {
      type: Number,
      required: true,
    },
    department: {
      type: String,
      required: true,
      trim: true,
    },
    storageProvider: {
      type: String,
      enum: ["local", "google_drive"],
      default: "google_drive",
      required: true,
    },
    driveFileId: {
      type: String,
      default: null,
      index: true,
    },
    fileName: {
      type: String,
      required: true,
      trim: true,
    },
    filePath: {
      type: String,
      required: true,
      trim: true,
    },
    fileUrl: {
      type: String,
      default: null,
      trim: true,
    },
    fileMimeType: {
      type: String,
      default: "application/pdf",
      trim: true,
    },
    fileSize: {
      type: Number,
      default: 0,
      min: 0,
    },
    status: {
      type: String,
      enum: ["generated", "revoked"],
      default: "generated",
      index: true,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    revokeReason: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
    },

    // Grouped NOC fields
    groupKey: {
      type: String,
      default: null,
      index: true,
    },
    groupAnchor: {
      type: Boolean,
      default: false,
    },
    groupVersion: {
      type: Number,
      default: 0,
      min: 0,
    },

    // Dispatch management
    dispatchStartedAt: {
      type: Date,
      default: null,
    },
    dispatchInProgress: {
      type: Boolean,
      default: false,
    },
    dispatchToken: {
      type: String,
      default: null,
    },
    lastDispatchedVersion: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastDispatchedAt: {
      type: Date,
      default: null,
    },
    lastDispatchedDriveFileId: {
      type: String,
      default: null,
    },

    // Preserve previous PDF versions
    revisionHistory: {
      type: [nocRevisionSchema],
      default: [],
    },

    // Organisation Gmail draft
    organisationDraftId: {
      type: String,
      default: null,
    },
    organisationDraftMailbox: {
      type: String,
      default: null,
    },
    organisationDraftStatus: {
      type: String,
      enum: ["pending", "created", "failed"],
      default: "pending",
    },
    organisationDraftCreatedAt: {
      type: Date,
      default: null,
    },
    organisationDraftUpdatedAt: {
      type: Date,
      default: null,
    },
    organisationDraftVersion: {
      type: Number,
      default: 0,
      min: 0,
    },
    organisationDraftError: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

nocSchema.index(
  {
    groupKey: 1,
    groupAnchor: 1,
  },
  {
    name: "unique_noc_group_anchor",
    unique: true,
    partialFilterExpression: {
      groupAnchor: true,
      groupKey: {
        $type: "string",
      },
    },
  },
);

export const NOC = mongoose.model("NOC", nocSchema);
