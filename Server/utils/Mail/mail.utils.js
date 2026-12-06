import nodemailer from "nodemailer";
import { nocMailTemplate } from "../../template/noc.template.js";

const DEFAULT_CONCURRENCY = 5;
let transporter = null;

// Check the SMTP Config
export const isMailConfigured = () =>
  Boolean(
    process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS,
  );

// Create and reuse mail transporter
const getTransporter = () => {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: String(process.env.SMTP_SECURE).toLowerCase() === "true",
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
      family: 4,
      pool: true,
      maxConnections: 3,
    });
  }

  return transporter;
};

// Send a single email with optional CC and attachments.
export const sendMail = async ({
  to,
  cc,
  subject,
  text,
  html,
  attachments,
}) => {
  return getTransporter().sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to,
    cc,
    subject,
    text,
    html,
    attachments,
  });
};

// Send multiple emails with bounded concurrency.
export const sendBulkMail = async (
  messages,
  { concurrency = DEFAULT_CONCURRENCY } = {},
) => {
  const result = {
    sent: 0,
    failed: [],
  };

  let cursor = 0;
  const worker = async () => {
    while (cursor < messages.length) {
      const message = messages[cursor++];
      try {
        const info = await sendMail(message);
        // Detect rejected recipients
        if (info.rejected?.length) {
          const rejectedEmails = info.rejected.map((email) =>
            String(email).trim().toLowerCase(),
          );
          const primaryRecipients = (
            Array.isArray(message.to) ? message.to : [message.to]
          ).map((email) => String(email).trim().toLowerCase());
          const primaryRejected = primaryRecipients.some((email) =>
            rejectedEmails.includes(email),
          );
          if (primaryRejected) {
            throw new Error("Primary email recipient rejected");
          }
          console.warn("Some CC recipients were rejected:", info.rejected);
        }
        result.sent += 1;
      } catch (error) {
        result.failed.push({
          to: message.to,
          error: error.message,
        });
      }
    }
  };

  const workerCount = Math.min(
    Math.max(1, Math.floor(Number(concurrency) || 5)),
    messages.length,
  );
  await Promise.all(Array.from({ length: workerCount }, worker));
  return result;
};

// Bulk NOC mail messages
const buildNocMessage = ({
  to,
  cc = [],
  studentName,
  organisationName,
  referenceNumber,
  fileName,
  pdfBuffer,
}) => {
  if (!to) {
    throw new Error("Recipient email is required");
  }

  if (!fileName) {
    throw new Error("NOC file name is required");
  }

  if (!Buffer.isBuffer(pdfBuffer) || !pdfBuffer.length) {
    throw new Error("Invalid NOC PDF buffer");
  }

  return {
    ...nocMailTemplate({
      studentName,
      organisationName,
      referenceNumber,
    }),
    to,
    cc,
    attachments: [
      {
        filename: fileName,
        content: pdfBuffer,
        contentType: "application/pdf",
      },
    ],
  };
};

/**
 * Email generated NOC PDFs to students.
 * TPO and SPOC email addresses are passed through CC.
 *
 * @param {Array<{
 *   to: string,
 *   cc?: string[],
 *   studentName: string,
 *   organisationName: string,
 *   referenceNumber: string,
 *   fileName: string,
 *   pdfBuffer: Buffer
 * }>} jobs
 */
export const sendNocMails = async (jobs) => {
  if (!jobs?.length) {
    return {
      sent: 0,
      failed: [],
    };
  }

  if (!isMailConfigured()) {
    console.warn("NOC mail skipped: SMTP is not configured.");

    return {
      sent: 0,
      failed: jobs.map((job) => ({
        to: job.to,
        error: "SMTP not configured",
      })),
    };
  }

  const messages = [];
  const invalidJobs = [];

  // Validate jobs individually
  for (const job of jobs) {
    try {
      messages.push(buildNocMessage(job));
    } catch (error) {
      invalidJobs.push({
        to: job?.to,
        error: error.message,
      });
    }
  }

  const result = await sendBulkMail(messages);

  return {
    sent: result.sent,
    failed: [...invalidJobs, ...result.failed],
  };
};
