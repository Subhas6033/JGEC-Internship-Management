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

// Get the OAuth token belonging to the actual SPOC
const getSpocRefreshToken = (spocEmail) => {
  const email = normalizeEmail(spocEmail);

  let tokenMap;

  try {
    tokenMap = JSON.parse(process.env.SPOC_GMAIL_REFRESH_TOKENS || "{}");
  } catch {
    throw new Error("Invalid SPOC_GMAIL_REFRESH_TOKENS configuration");
  }

  const refreshToken = tokenMap[email];

  if (!refreshToken) {
    throw new Error(`Gmail authorization not configured for SPOC: ${email}`);
  }

  return refreshToken;
};

// Create Gmail API client for the concerned SPOC
const getSpocGmailClient = (spocEmail) => {
  const oauth2Client = new google.auth.OAuth2(
    getRequiredEnv("GOOGLE_CLIENT_ID"),
    getRequiredEnv("GOOGLE_CLIENT_SECRET"),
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

// This transport does NOT send an email.
// It only generates the raw MIME message.
const mimeTransporter = nodemailer.createTransport({
  streamTransport: true,
  buffer: true,
  newline: "windows",
});

/**
 * Save an organisation NOC email as a Gmail draft.
 *
 * This function NEVER sends the organisation email.
 */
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
}) => {
  const senderEmail = normalizeEmail(spocEmail);

  if (!senderEmail) {
    throw new Error("SPOC email is required");
  }

  if (!subject || !html) {
    throw new Error("Draft subject and body are required");
  }

  if (
    !Buffer.isBuffer(pdfBuffer) ||
    !pdfBuffer.length ||
    pdfBuffer.subarray(0, 5).toString() !== "%PDF-"
  ) {
    throw new Error("Invalid NOC PDF attachment");
  }

  const gmail = getSpocGmailClient(senderEmail);

  // Construct the email without sending it
  const mimeMessage = await mimeTransporter.sendMail({
    from: {
      name: spocName || "Internship Coordinator, JGEC",
      address: senderEmail,
    },
    /*    Leave recipient blank when organisation email
     is unavailable. SPOC can enter it manually. */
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

  const raw = Buffer.from(mimeMessage.message).toString("base64url");

  // IMPORTANT:
  // drafts.create saves the email without sending it.
  // Use the concerned SPOC email as the mailbox ID.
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

  console.info(`Organisation NOC draft created for ${senderEmail}`);

  return {
    draftId,
    messageId: response.data.message?.id || null,
    mailbox: senderEmail,
    status: "draft",
    createdAt: new Date(),
  };
};
