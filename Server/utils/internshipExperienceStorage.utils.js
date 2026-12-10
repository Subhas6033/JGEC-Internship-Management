import { google } from "googleapis";
import { Readable } from "node:stream";
import { deleteNocPdf } from "./nocStorage.utils.js";

const FOLDER_MIME_TYPE = "application/vnd.google-apps.folder";
const isProd = process.env.NODE_ENV === "production";
const getRequiredEnv = (name) => {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
};

const getDrive = () => {
  const oauth2Client = new google.auth.OAuth2(
    getRequiredEnv(isProd ? "PROD_GOOGLE_CLIENT_ID" : "DEV_GOOGLE_CLIENT_ID"),
    getRequiredEnv(
      isProd ? "PROD_GOOGLE_CLIENT_SECRET" : "DEV_GOOGLE_CLIENT_SECRET",
    ),
    getRequiredEnv("GOOGLE_REDIRECT_URI"),
  );

  oauth2Client.setCredentials({
    refresh_token: getRequiredEnv(
      isProd ? "PROD_GOOGLE_REFRESH_TOKEN" : "DEV_GOOGLE_REFRESH_TOKEN",
    ),
  });

  return google.drive({
    version: "v3",
    auth: oauth2Client,
  });
};

const getRootFolderId = () =>
  getRequiredEnv(
    isProd
      ? "PROD_GOOGLE_EXPERIENCE_ROOT_FOLDER_ID"
      : "DEV_GOOGLE_EXPERIENCE_ROOT_FOLDER_ID",
  );

const sanitizeFolderName = (value) => {
  const name = String(value ?? "")
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "_");
  if (!name || name === "." || name === "..") {
    throw new Error("A valid experience folder name is required");
  }
  return name;
};

const escapeDriveQuery = (value) =>
  String(value).replace(/\\/g, "\\\\").replace(/'/g, "\\'");

const getOrCreateFolder = async (drive, name, parentId) => {
  const safeName = sanitizeFolderName(name);
  const response = await drive.files.list({
    q: [
      `name = '${escapeDriveQuery(safeName)}'`,
      `mimeType = '${FOLDER_MIME_TYPE}'`,
      "trashed = false",
      `'${escapeDriveQuery(parentId)}' in parents`,
    ].join(" and "),
    pageSize: 100,
    spaces: "drive",
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
    fields: "files(id,name)",
  });
  const existing = response.data.files?.[0];
  if (existing?.id) return existing.id;

  const created = await drive.files.create({
    requestBody: {
      name: safeName,
      mimeType: FOLDER_MIME_TYPE,
      parents: [parentId],
    },
    supportsAllDrives: true,
    fields: "id",
  });
  if (!created.data.id) throw new Error("Could not create experience folder");
  return created.data.id;
};

export const uploadExperienceFile = async ({
  applicationId,
  department,
  studentName,
  buffer,
  mimeType,
  suffix,
}) => {
  if (!Buffer.isBuffer(buffer) || !buffer.length) {
    throw new Error("A valid file buffer is required");
  }

  const drive = getDrive();

  const rootFolderId = getRootFolderId();
  const departmentFolderId = await getOrCreateFolder(
    drive,
    department,
    rootFolderId,
  );
  const studentFolderId = await getOrCreateFolder(
    drive,
    studentName,
    departmentFolderId,
  );

  const fileName = `${applicationId}-${suffix}`;

  const response = await drive.files.create({
    requestBody: {
      name: fileName,
      mimeType,
      parents: [studentFolderId],
      appProperties: {
        applicationId: String(applicationId),
        module: "internship-experience",
      },
    },

    media: {
      mimeType,
      body: Readable.from(buffer),
    },

    supportsAllDrives: true,

    fields: "id,name,size,mimeType",
  });

  const uploadedFile = response.data;

  if (!uploadedFile.id) {
    throw new Error("Google Drive upload did not return a file ID");
  }

  return {
    driveFileId: uploadedFile.id,
    fileName: uploadedFile.name || fileName,
    fileSize: Number(uploadedFile.size ?? buffer.length),
    mimeType,
  };
};

export const deleteExperienceFile = deleteNocPdf;
