import { google } from "googleapis";
import { Readable } from "node:stream";

// Constant Values
const FOLDER_MIME_TYPE = "application/vnd.google-apps.folder";
const PDF_MIME_TYPE = "application/pdf";

// ENV config
function getRequiredEnv(name) {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

const isProd = process.env.NODE_ENV === "production";

// Drive auth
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

const drive = google.drive({
  version: "v3",
  auth: oauth2Client,
});

const getRootFolderId = () =>
  getRequiredEnv(
    isProd ? "PROD_GOOGLE_NOC_ROOT_FOLDER_ID" : "DEV_GOOGLE_NOC_ROOT_FOLDER_ID",
  );

// Sanitize department code
const sanitizeDepartment = (department) => {
  const value = String(department || "GEN")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "");

  return value || "GEN";
};

// Sanitize Google Drive folder name
const sanitizeFolderName = (value) => {
  const result = String(value ?? "")
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "_");

  if (!result || result === "." || result === "..") {
    throw new Error("Invalid Google Drive folder name");
  }

  return result;
};

// Sanitize PDF filename
const sanitizeFileName = (fileName) => {
  let result = String(fileName ?? "")
    .split(/[\\/]/)
    .pop()
    .replace(/[\x00-\x1F<>:"/\\|?*]/g, "_")
    .trim();

  if (!result || result === "." || result === "..") {
    throw new Error("A valid NOC filename is required");
  }

  if (!result.toLowerCase().endsWith(".pdf")) {
    result += ".pdf";
  }

  return result;
};

// Escape Google Drive query values
const escapeDriveQuery = (value) =>
  String(value).replace(/\\/g, "\\\\").replace(/'/g, "\\'");

// Validate PDF buffer
const validatePdfBuffer = (pdfBuffer) => {
  if (!Buffer.isBuffer(pdfBuffer) || pdfBuffer.length === 0) {
    throw new Error("A valid PDF buffer is required");
  }

  if (pdfBuffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
    throw new Error("The supplied buffer is not a valid PDF");
  }

  return pdfBuffer;
};

// Validate Google Drive file ID
const validateDriveFileId = (driveFileId) => {
  if (typeof driveFileId !== "string" || !driveFileId.trim()) {
    throw new Error("Google Drive file ID is required");
  }

  return driveFileId.trim();
};

// Get or Create Drive Folder
async function getOrCreateFolder(name, parentId) {
  const safeName = sanitizeFolderName(name);

  let pageToken;

  // Find existing folder
  do {
    const response = await drive.files.list({
      q: [
        `name = '${escapeDriveQuery(safeName)}'`,
        `mimeType = '${FOLDER_MIME_TYPE}'`,
        "trashed = false",
        `'${escapeDriveQuery(parentId)}' in parents`,
      ].join(" and "),

      pageSize: 100,
      pageToken,
      spaces: "drive",
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
      fields: "nextPageToken,files(id,name,mimeType,parents)",
    });

    const folder = response.data.files?.[0];
    if (folder?.id) {
      return folder.id;
    }
    pageToken = response.data.nextPageToken;
  } while (pageToken);

  // Create folder if not found
  const created = await drive.files.create({
    requestBody: {
      name: safeName,
      mimeType: FOLDER_MIME_TYPE,
      parents: [parentId],
    },
    supportsAllDrives: true,
    fields: "id,name",
  });

  if (!created.data.id) {
    throw new Error(`Could not create Google Drive folder: ${safeName}`);
  }

  return created.data.id;
}

/* SAVE NOC PDF TO GOOGLE DRIVE

Folder structure:
JGEC-NOCs/
    Academic Year/
         Department/
               NOC.pdf

Called when SPOC generates the NOC.
No email is sent from this function.
 */

export const saveNocPdf = async ({
  pdfBuffer,
  academicYear,
  department,
  fileName,
}) => {
  validatePdfBuffer(pdfBuffer);
  const year = Number(academicYear);
  if (!Number.isInteger(year) || year < 2000 || year > 9999) {
    throw new Error("A valid four-digit academic year is required");
  }
  const safeDepartment = sanitizeDepartment(department);
  const safeFileName = sanitizeFileName(fileName);
  const rootFolderId = getRootFolderId();
  // Get or create academic year folder
  const yearFolderId = await getOrCreateFolder(String(year), rootFolderId);
  // Get or create department folder
  const departmentFolderId = await getOrCreateFolder(
    safeDepartment,
    yearFolderId,
  );

  // Upload PDF to Google Drive
  const uploaded = await drive.files.create({
    requestBody: {
      name: safeFileName,
      mimeType: PDF_MIME_TYPE,
      parents: [departmentFolderId],
    },
    media: {
      mimeType: PDF_MIME_TYPE,
      body: Readable.from(pdfBuffer),
    },

    supportsAllDrives: true,
    fields: "id,name,mimeType,size,createdTime",
  });

  const driveFileId = uploaded.data.id;
  if (!driveFileId) {
    throw new Error("Google Drive upload did not return a file ID");
  }
  console.info(`NOC PDF uploaded successfully: ${safeFileName}`);

  return {
    storageProvider: "google_drive",
    driveFileId,
    // Compatibility fields
    filePath: driveFileId,
    relativeFilePath: driveFileId,
    absoluteFilePath: null,
    fileName: uploaded.data.name || safeFileName,
    fileUrl: null,
    fileSize: Number(uploaded.data.size ?? pdfBuffer.length),
    mimeType: PDF_MIME_TYPE,
    createdAt: uploaded.data.createdTime
      ? new Date(uploaded.data.createdTime)
      : new Date(),
  };
};

/* DOWNLOAD NOC PDF AS BUFFER
Called when Admin approves and sends the NOC.
This function returns the original PDF generated by SPOC
as a Buffer that Nodemailer can use as an attachment. */

export const downloadNocPdf = async (driveFileId) => {
  const fileId = validateDriveFileId(driveFileId);

  try {
    // Download original PDF from Google Drive
    const response = await drive.files.get(
      {
        fileId,
        alt: "media",
        supportsAllDrives: true,
      },
      {
        responseType: "arraybuffer",
      },
    );

    // Convert response data to Node.js Buffer
    const pdfBuffer = Buffer.from(response.data);

    // Validate downloaded PDF
    validatePdfBuffer(pdfBuffer);
    console.info(`NOC PDF downloaded successfully: ${fileId}`);
    return pdfBuffer;
  } catch (error) {
    console.error(`Failed to download NOC PDF: ${fileId}`, error.message);
    throw error;
  }
};

/* STREAM NOC PDF
Used by authenticated backend PDF viewing
and downloading routes.
 */
export const getNocPdfStream = async (driveFileId) => {
  const fileId = validateDriveFileId(driveFileId);

  const response = await drive.files.get(
    {
      fileId,
      alt: "media",
      supportsAllDrives: true,
    },
    {
      responseType: "stream",
    },
  );

  return response.data;
};

/* DELETE NOC PDF

Used during:
- Failed database transactions
- NOC regeneration
- Orphan PDF cleanup

Shared PDFs must not be deleted while referenced
by other NOC records. */

export const deleteNocPdf = async (driveFileId) => {
  if (!driveFileId) {
    return;
  }

  const fileId = validateDriveFileId(driveFileId);

  try {
    await drive.files.delete({
      fileId,
      supportsAllDrives: true,
    });

    console.info(`NOC PDF deleted successfully: ${fileId}`);
  } catch (error) {
    const status = Number(error.response?.status ?? error.code);

    // Already deleted or no longer available
    if ([404, 410].includes(status)) {
      return;
    }

    console.error(`Failed to delete NOC PDF: ${fileId}`, error.message);

    throw error;
  }
};

// Check if NOC pdf exists or not
export const nocPdfExists = async (driveFileId) => {
  if (!driveFileId) {
    return false;
  }

  const fileId = validateDriveFileId(driveFileId);

  try {
    const response = await drive.files.get({
      fileId,
      supportsAllDrives: true,
      fields: "id,mimeType,trashed",
    });

    return (
      response.data.mimeType === PDF_MIME_TYPE && response.data.trashed !== true
    );
  } catch (error) {
    const status = Number(error.response?.status ?? error.code);

    if ([404, 410].includes(status)) {
      return false;
    }

    // Do not treat authentication or network failures
    // as missing files.
    throw error;
  }
};
