import { google } from "googleapis";
import nodemailer from "nodemailer";

const normalizeEmail = (email) =>
  String(email || "")
    .trim()
    .toLowerCase();

const getRequiredEnv = (name) => {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(`Missing environment variable: ${name}`);
  }

  return value;
};

const isProd = process.env.NODE_ENV === "production";

// Get the OAuth token belonging to the actual SPOC.
const getSpocRefreshToken = (spocEmail) => {
  const email = normalizeEmail(spocEmail);

  let tokenMap;

  try {
    tokenMap = JSON.parse(
      isProd
        ? process.env.PROD_SPOC_GMAIL_REFRESH_TOKENS
        : process.env.DEV_SPOC_GMAIL_REFRESH_TOKENS || "{}",
    );
  } catch {
    throw new Error("Invalid SPOC_GMAIL_REFRESH_TOKENS configuration");
  }

  const refreshToken = tokenMap[email];

  if (!refreshToken) {
    throw new Error(`Gmail authorization not configured for SPOC: ${email}`);
  }

  return refreshToken;
};

// Create Gmail API client.
const getSpocGmailClient = (spocEmail) => {
  const oauth2Client = new google.auth.OAuth2(
    getRequiredEnv(isProd ? "PROD_GOOGLE_CLIENT_ID" : "DEV_GOOGLE_CLIENT_ID"),
    getRequiredEnv(
      isProd ? "PROD_GOOGLE_CLIENT_SECRET" : "DEV_GOOGLE_CLIENT_SECRET",
    ),
    getRequiredEnv("GOOGLE_REDIRECT_URI"),
  );

  oauth2Client.setCredentials({
    refresh_token: getSpocRefreshToken(spocEmail),
  });

  return google.gmail({
    version: "v1",
    auth: oauth2Client,
  });
};

// This transport generates MIME messages only.
// It never sends organisation emails.
const mimeTransporter = nodemailer.createTransport({
  streamTransport: true,
  buffer: true,
  newline: "windows",
});

const buildRawDraftMessage = async ({
  senderEmail,
  spocName,
  to,
  cc = [],
  subject,
  html,
  text,
  fileName,
  pdfBuffer,
}) => {
  if (!subject || !html) {
    throw new Error("Draft subject and body are required");
  }

  if (!fileName) {
    throw new Error("NOC filename is required");
  }

  if (
    !Buffer.isBuffer(pdfBuffer) ||
    !pdfBuffer.length ||
    pdfBuffer.subarray(0, 5).toString() !== "%PDF-"
  ) {
    throw new Error("Invalid NOC PDF attachment");
  }

  const mimeMessage = await mimeTransporter.sendMail({
    from: {
      name: spocName || "Internship Coordinator, JGEC",

      address: senderEmail,
    },
    to: to || undefined,
    cc: cc.length ? cc : undefined,
    replyTo: senderEmail,
    subject,
    html,
    text,

    attachments: [
      {
        filename: fileName,
        content: pdfBuffer,
        contentType: "application/pdf",
        contentDisposition: "attachment",
      },
    ],
  });

  return Buffer.from(mimeMessage.message).toString("base64url");
};

const isDraftNotFound = (error) => {
  const status = Number(error.response?.status || error.code);

  return status === 404;
};

// Create or update a Gmail organisation NOC draft.
export const createSpocGmailDraft = async ({
  spocEmail,
  spocName,
  to,
  cc = [],
  subject,
  html,
  text,
  fileName,
  pdfBuffer,

  existingDraftId = null,

  existingDraftMailbox = null,
}) => {
  const senderEmail = normalizeEmail(spocEmail);

  if (!senderEmail) {
    throw new Error("SPOC email is required");
  }

  if (
    existingDraftId &&
    existingDraftMailbox &&
    normalizeEmail(existingDraftMailbox) !== senderEmail
  ) {
    throw new Error("Existing Gmail draft belongs to another SPOC mailbox");
  }

  const gmail = getSpocGmailClient(senderEmail);

  const raw = await buildRawDraftMessage({
    senderEmail,
    spocName,
    to,
    cc,
    subject,
    html,
    text,
    fileName,
    pdfBuffer,
  });

  // Update the existing draft instead of creating duplicates.
  if (existingDraftId) {
    try {
      const response = await gmail.users.drafts.update({
        userId: senderEmail,
        id: existingDraftId,
        requestBody: {
          id: existingDraftId,
          message: {
            raw,
          },
        },
      });

      const draftId = response.data.id;

      if (!draftId) {
        throw new Error("Gmail API did not return an updated draft ID");
      }

      console.info(`Organisation NOC draft updated for ${senderEmail}`);

      return {
        draftId,
        messageId: response.data.message?.id || null,
        mailbox: senderEmail,
        status: "draft",
        action: "updated",
        updatedAt: new Date(),
      };
    } catch (error) {
      if (!isDraftNotFound(error)) {
        throw error;
      }

      // The old draft may have been sent or deleted.
      console.warn(
        `Existing Gmail draft ${existingDraftId} no longer exists. Creating replacement draft.`,
      );
    }
  }

  // Create a new draft if one does not exist.
  const response = await gmail.users.drafts.create({
    userId: senderEmail,
    requestBody: {
      message: {
        raw,
      },
    },
  });

  const draftId = response.data.id;

  if (!draftId) {
    throw new Error("Gmail API did not return a draft ID");
  }

  const now = new Date();

  console.info(`Organisation NOC draft created for ${senderEmail}`);

  return {
    draftId,
    messageId: response.data.message?.id || null,
    mailbox: senderEmail,
    status: "draft",
    action: existingDraftId ? "recreated" : "created",
    createdAt: now,
    updatedAt: now,
  };
};
