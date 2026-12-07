import { google } from "googleapis";
import { Readable } from "node:stream";
import { deleteNocPdf } from "./nocStorage.utils.js";

const getRequiredEnv = (name) => {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
};

const getDrive = () => {
  const oauth2Client = new google.auth.OAuth2(
    getRequiredEnv("GOOGLE_CLIENT_ID"),
    getRequiredEnv("GOOGLE_CLIENT_SECRET"),
    getRequiredEnv("GOOGLE_REDIRECT_URI"),
  );

  oauth2Client.setCredentials({
    refresh_token: getRequiredEnv("GOOGLE_REFRESH_TOKEN"),
  });

  return google.drive({
    version: "v3",
    auth: oauth2Client,
  });
};

const getRootFolderId = () =>
  getRequiredEnv("GOOGLE_EXPERIENCE_ROOT_FOLDER_ID");

export const uploadExperienceFile = async ({
  applicationId,
  buffer,
  mimeType,
  suffix,
}) => {
  if (!Buffer.isBuffer(buffer) || !buffer.length) {
    throw new Error("A valid file buffer is required");
  }

  const drive = getDrive();

  const fileName = `${applicationId}-${suffix}`;

  const response = await drive.files.create({
    requestBody: {
      name: fileName,
      mimeType,
      parents: [getRootFolderId()],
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
