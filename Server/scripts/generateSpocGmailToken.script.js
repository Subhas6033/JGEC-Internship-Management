import dotenv from "dotenv";
import { google } from "googleapis";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";

// Load .env from Server directory
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({
  path: path.resolve(__dirname, "../.env"),
});

const getRequiredEnv = (name) => {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(`Missing environment variable: ${name}`);
  }

  return value;
};

const isProd = process.env.NODE_ENV === "production";

// OAuth configuration
const CLIENT_ID = getRequiredEnv(
  isProd ? "PROD_GOOGLE_CLIENT_ID" : "DEV_GOOGLE_CLIENT_ID",
);
const CLIENT_SECRET = getRequiredEnv(
  isProd ? "PROD_GOOGLE_CLIENT_SECRET" : "DEV_GOOGLE_CLIENT_SECRET",
);
const HOST = "127.0.0.1";
const PORT = 5050;
const REDIRECT_URI = `http://${HOST}:${PORT}/oauth2callback`;
const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.compose";

// Create OAuth client
const oauth2Client = new google.auth.OAuth2(
  CLIENT_ID,
  CLIENT_SECRET,
  REDIRECT_URI,
);

// OAuth security state
const state = randomBytes(32).toString("hex");

// Generate authorization URL
const authorizationUrl = oauth2Client.generateAuthUrl({
  access_type: "offline",
  prompt: "consent select_account",
  redirect_uri: REDIRECT_URI,
  scope: [GMAIL_SCOPE, "openid", "email"],
  state,
});

// Create temporary HTTP server
const server = http.createServer(async (req, res) => {
  const requestUrl = new URL(req.url, `http://${HOST}:${PORT}`);

  // Health check endpoint
  if (requestUrl.pathname === "/health") {
    res.writeHead(200, {
      "Content-Type": "application/json",
    });

    res.end(
      JSON.stringify({
        success: true,
        message: "OAuth callback server is running",
        host: HOST,
        port: PORT,
        redirectUri: REDIRECT_URI,
      }),
    );

    return;
  }

  // Ignore unrelated browser requests
  if (requestUrl.pathname !== "/oauth2callback") {
    res.writeHead(404);
    res.end("Not found");
    return;
  }

  try {
    const receivedState = requestUrl.searchParams.get("state");
    const code = requestUrl.searchParams.get("code");
    const oauthError = requestUrl.searchParams.get("error");
    if (receivedState !== state) {
      res.writeHead(400);
      res.end("Invalid OAuth state. Use the latest authorization URL.");
      return;
    }

    if (oauthError) {
      throw new Error(`Google authorization failed: ${oauthError}`);
    }

    if (!code) {
      throw new Error("Authorization code not received");
    }

    console.log("\nAuthorization callback received.");

    // Exchange authorization code for tokens
    const { tokens } = await oauth2Client.getToken(code);

    if (!tokens.refresh_token) {
      throw new Error("Refresh token not returned");
    }

    if (!tokens.id_token) {
      throw new Error("Google account identity not returned");
    }

    // Verify the authorized Google account
    const ticket = await oauth2Client.verifyIdToken({
      idToken: tokens.id_token,
      audience: CLIENT_ID,
    });

    const account = ticket.getPayload();

    if (!account?.email || !account.email_verified) {
      throw new Error("Google account email could not be verified");
    }

    if (tokens.scope && !tokens.scope.split(/\s+/).includes(GMAIL_SCOPE)) {
      throw new Error("Gmail compose permission not granted");
    }

    const mailbox = account.email.trim().toLowerCase();

    console.log("\n========================================");
    console.log("GMAIL AUTHORIZATION SUCCESSFUL");
    console.log("========================================");
    console.log("\nAuthorized mailbox:");
    console.log(mailbox);
    console.log("\nRefresh token:");
    console.log(tokens.refresh_token);
    console.log("\nAdd this entry to your .env:");
    console.log(
      `SPOC_GMAIL_REFRESH_TOKENS='${JSON.stringify({
        [mailbox]: tokens.refresh_token,
      })}'`,
    );
    console.log("\nMerge with existing SPOC tokens if present.");

    // Display success page
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    });

    res.end(`
        <!DOCTYPE html>
        <html lang="en">
        <head>
          <meta charset="UTF-8">
          <title>JGEC Gmail Authorization</title>
        </head>

        <body style="
          font-family:Arial,sans-serif;
          background:#f1f5f9;
          padding:60px 20px;
          text-align:center;
        ">

          <div style="
            max-width:500px;
            margin:auto;
            background:white;
            padding:35px;
            border-radius:12px;
          ">

            <h1 style="color:#15803d;">
              Authorization Successful
            </h1>

            <h2>
              JGEC Internship Management System
            </h2>

            <p>
              Gmail authorization completed successfully.
            </p>

            <p>
              Your refresh token is available
              in the terminal.
            </p>

            <p>
              You may now close this browser tab.
            </p>

          </div>

        </body>
        </html>
      `);

    // Close only after successful authorization
    res.on("finish", () => {
      server.close();
    });
  } catch (error) {
    console.error("\nAuthorization failed:", error.message);

    res.writeHead(500, {
      "Content-Type": "text/plain",
      "Cache-Control": "no-store",
    });

    res.end("Authorization failed. Check the terminal.");

    // Keep server alive for diagnosis.
    // Restart the script before a fresh OAuth attempt.
  }
});

// Handle server startup errors
server.on("error", (error) => {
  console.error("\nCallback server error:", error.message);

  if (error.code === "EADDRINUSE") {
    console.error(`Port ${PORT} is already in use.`);
  }

  process.exitCode = 1;
});

// Start callback server
server.listen(PORT, HOST, () => {
  console.log("\n========================================");
  console.log("JGEC SPOC GMAIL AUTHORIZATION");
  console.log("========================================");
  console.log("\nServer is running successfully.");
  console.log(`\nHealth check: http://${HOST}:${PORT}/health`);
  console.log(`\nCallback URL: ${REDIRECT_URI}`);
  console.log("\nOpen the following authorization URL:\n");
  console.log(authorizationUrl);
  console.log("\nWaiting for Google authorization callback...");
  console.log("DO NOT CLOSE THIS TERMINAL.");
});

// Graceful shutdown
process.on("SIGINT", () => {
  console.log("\nClosing callback server...");

  server.close(() => {
    process.exit(0);
  });
});
