const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const ROOT = process.cwd();

const excludedDirectories = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  "coverage",
  "uploads",
  "noc-backup",
]);

function findFiles(directory, fileName) {
  const results = [];

  for (const entry of fs.readdirSync(directory, {
    withFileTypes: true,
  })) {
    const fullPath = path.join(directory, entry.name);

    if (entry.isSymbolicLink()) continue;

    if (entry.isDirectory() && !excludedDirectories.has(entry.name)) {
      results.push(...findFiles(fullPath, fileName));
    } else if (entry.isFile() && entry.name === fileName) {
      results.push(fullPath);
    }
  }

  return results;
}

function findFile(fileName, predicate = () => true) {
  const files = findFiles(ROOT, fileName).filter((file) =>
    predicate(fs.readFileSync(file, "utf8")),
  );

  if (files.length !== 1) {
    throw new Error(`Expected one ${fileName}, found ${files.length}`);
  }

  return files[0];
}

function findAdminService(directory) {
  const results = [];

  for (const entry of fs.readdirSync(directory, {
    withFileTypes: true,
  })) {
    const fullPath = path.join(directory, entry.name);

    if (entry.isSymbolicLink()) continue;

    if (entry.isDirectory() && !excludedDirectories.has(entry.name)) {
      results.push(...findAdminService(fullPath));
    } else if (entry.isFile() && entry.name.endsWith(".service.js")) {
      const source = fs.readFileSync(fullPath, "utf8");

      if (
        source.includes("export const approveAndSendNOC") &&
        source.includes("export const getNOCStats")
      ) {
        results.push(fullPath);
      }
    }
  }

  return results;
}

function replaceOnce(source, search, replacement) {
  const position = source.indexOf(search);

  if (position === -1) {
    throw new Error(`Required code not found: ${search.slice(0, 100)}`);
  }

  if (source.indexOf(search, position + search.length) !== -1) {
    throw new Error(`Multiple matching sections: ${search.slice(0, 100)}`);
  }

  return (
    source.slice(0, position) +
    replacement +
    source.slice(position + search.length)
  );
}

const generateGroupedNoc = async ({
  applicationId,
  generatedBy,
  regenerate = false,
}) => {
  validateObjectId(applicationId, "Invalid application ID");
  validateObjectId(generatedBy, "Invalid SPOC user ID");

  const admin = await getHeadAdmin();
  const savedDriveFileIds = new Set();

  let result = null;

  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      const session = await mongoose.startSession();

      try {
        await session.withTransaction(async () => {
          result = null;

          const application = await StudentApplication.findById(applicationId)
            .populate("student")
            .populate("organisation")
            .session(session);

          if (!application) {
            throw new APIERR(HTTP_STATUS.NOT_FOUND, "Application not found");
          }

          const student = application.student;

          if (!student || !application.organisation || !student.department) {
            throw new APIERR(
              HTTP_STATUS.BAD_REQUEST,
              "Student, organisation and department are required",
            );
          }

          const organisation = idOf(application.organisation);

          const department = getDepartmentCode(student.department);

          const groupKey = JSON.stringify([
            String(organisation),
            department,
            dateKey(application.tentativeStartDate),
            dateKey(application.tentativeEndDate),
          ]);

          const current = await NOC.findOne({
            application: application._id,
          }).session(session);

          if (current && current.status !== "generated") {
            throw new APIERR(HTTP_STATUS.BAD_REQUEST, "NOC has been revoked");
          }

          if (
            current &&
            (String(current.student) !== String(student._id) ||
              String(current.organisation) !== String(organisation))
          ) {
            throw new APIERR(409, "NOC does not match the application");
          }

          if (regenerate && !current) {
            throw new APIERR(
              HTTP_STATUS.NOT_FOUND,
              "NOC has not been generated",
            );
          }

          if (
            current &&
            !regenerate &&
            application.status === NOC_SENT_STATUS
          ) {
            result = current;
            return;
          }

          if (
            ![SPOC_APPROVED_STATUS, PENDING_ADMIN_STATUS].includes(
              application.status,
            )
          ) {
            throw new APIERR(
              HTTP_STATUS.BAD_REQUEST,
              "Application is not eligible for NOC generation",
            );
          }

          if (current && !current.groupKey) {
            if (regenerate) {
              throw new APIERR(
                409,
                "Legacy NOC requires migration before grouped regeneration",
              );
            }

            await StudentApplication.updateOne(
              {
                _id: application._id,
                status: {
                  $in: [SPOC_APPROVED_STATUS, PENDING_ADMIN_STATUS],
                },
              },
              {
                $set: {
                  status: PENDING_ADMIN_STATUS,
                  noc: current._id,
                  nocGeneratedAt: current.generatedAt,
                  nocSentAt: null,
                },
              },
              {
                session,
                runValidators: true,
              },
            );

            result = current;
            return;
          }

          const anchor = await NOC.findOne({
            groupKey,
            groupAnchor: true,
          }).session(session);

          if (current && (!anchor || current.groupKey !== groupKey)) {
            throw new APIERR(409, "NOC group membership changed");
          }

          if (
            anchor &&
            (anchor.dispatchStartedAt || anchor.status !== "generated")
          ) {
            if (current && !regenerate) {
              result = current;
              return;
            }

            throw new APIERR(
              409,
              "NOC group is locked for dispatch. An authorised revision is required.",
            );
          }

          const candidates = await StudentApplication.find({
            organisation,

            tentativeStartDate: dateRange(application.tentativeStartDate),

            tentativeEndDate: dateRange(application.tentativeEndDate),

            status: {
              $in: [
                SPOC_APPROVED_STATUS,
                PENDING_ADMIN_STATUS,
                NOC_SENT_STATUS,
              ],
            },
          })
            .populate("student")
            .populate("organisation")
            .sort({ _id: 1 })
            .session(session);

          const matching = candidates.filter(
            (item) =>
              item.student &&
              getDepartmentCode(item.student.department) === department,
          );

          const existing = await NOC.find({
            application: {
              $in: matching.map((item) => item._id),
            },
          }).session(session);

          const byApplication = new Map(
            existing.map((noc) => [String(noc.application), noc]),
          );

          if (
            matching.some((item) => item.status === NOC_SENT_STATUS) ||
            existing.some((noc) => noc.dispatchStartedAt)
          ) {
            if (current && !regenerate) {
              result = current;
              return;
            }

            throw new APIERR(
              409,
              "A matching NOC has already entered dispatch",
            );
          }

          if (
            existing.some(
              (noc) => noc.groupKey !== groupKey || noc.status !== "generated",
            )
          ) {
            throw new APIERR(
              409,
              "Matching legacy or revoked NOC requires reconciliation",
            );
          }

          if (
            matching.some(
              (item) =>
                item.noc &&
                String(item.noc) !==
                  String(byApplication.get(String(item._id))?._id),
            )
          ) {
            throw new APIERR(
              409,
              "An application has an inconsistent NOC reference",
            );
          }

          if (anchor) {
            const members = await NOC.find({
              groupKey,
            }).session(session);

            const membershipChanged = members.some(
              (noc) =>
                !matching.some(
                  (item) => String(item._id) === String(noc.application),
                ),
            );

            if (membershipChanged) {
              throw new APIERR(409, "Existing NOC group membership changed");
            }

            if (
              !regenerate &&
              current &&
              matching.every(
                (item) =>
                  byApplication.has(String(item._id)) &&
                  item.status === PENDING_ADMIN_STATUS,
              )
            ) {
              result = current;
              return;
            }

            const locked = await NOC.updateOne(
              {
                _id: anchor._id,
                dispatchStartedAt: null,
                status: "generated",
              },
              {
                $inc: {
                  groupVersion: 1,
                },
              },
              {
                session,
              },
            );

            if (!locked.matchedCount) {
              throw new APIERR(409, "NOC group is locked for dispatch");
            }
          }

          const generatedAt = anchor?.generatedAt || new Date();

          const academicYear =
            anchor?.academicYear ||
            Number(
              new Intl.DateTimeFormat("en", {
                timeZone: "Asia/Kolkata",
                year: "numeric",
              }).format(generatedAt),
            );

          const referenceNumber =
            anchor?.referenceNumber ||
            (await createNocReference({
              department,
              session,
            }));

          const primaryId = String(anchor?.application || application._id);

          matching.sort(
            (a, b) =>
              Number(String(b._id) === primaryId) -
              Number(String(a._id) === primaryId),
          );

          if (
            !matching.length ||
            !matching.some((item) => String(item._id) === String(applicationId))
          ) {
            throw new APIERR(409, "No matching approved applications");
          }

          const items = matching.map((item) => ({
            application: item,

            student: {
              ...item.student.toObject(),
              semester: item.semester,
            },
          }));

          const pdfBuffer = await buildBulkNocPdfBuffer({
            items,
            referenceNumber,
            generatedAt,
            academicYear,
            department,
            spocIds: [generatedBy],
            admin,
          });

          validatePdfBuffer(pdfBuffer);

          const fileName = buildNocFileName(referenceNumber);

          const savedFile = await saveNocPdf({
            pdfBuffer,
            academicYear,
            department,
            fileName,
          });

          if (savedFile?.driveFileId) {
            savedDriveFileIds.add(savedFile.driveFileId);
          }

          validateSavedFile(savedFile);

          const storage = {
            storageProvider: savedFile.storageProvider,

            driveFileId: savedFile.driveFileId,

            fileName: savedFile.fileName || fileName,

            filePath: savedFile.driveFileId,

            fileMimeType: savedFile.mimeType || "application/pdf",

            fileSize: savedFile.fileSize ?? pdfBuffer.length,
          };

          for (const item of matching) {
            let noc = byApplication.get(String(item._id));

            if (noc) {
              if (noc.driveFileId) {
                savedDriveFileIds.add(noc.driveFileId);
              }

              Object.assign(noc, storage);

              await noc.save({
                session,
              });
            } else {
              [noc] = await NOC.create(
                [
                  {
                    ...storage,

                    application: item._id,
                    student: item.student._id,
                    organisation,

                    referenceNumber,
                    generatedBy,
                    generatedAt,
                    academicYear,
                    department,

                    groupKey,

                    groupAnchor: !anchor && String(item._id) === primaryId,

                    fileUrl: `/applications/spoc/${item._id}/noc/pdf`,

                    status: "generated",
                  },
                ],
                {
                  session,
                },
              );
            }

            const updateResult = await StudentApplication.updateOne(
              {
                _id: item._id,

                status: {
                  $in: [SPOC_APPROVED_STATUS, PENDING_ADMIN_STATUS],
                },
              },
              {
                $set: {
                  status: PENDING_ADMIN_STATUS,
                  noc: noc._id,
                  nocGeneratedAt: generatedAt,
                  nocSentAt: null,
                },
              },
              {
                session,
                runValidators: true,
              },
            );

            if (!updateResult.matchedCount) {
              throw new APIERR(
                409,
                "Application status changed during NOC generation",
              );
            }

            if (String(item._id) === String(applicationId)) {
              result = noc;
            }
          }

          console.info(
            `Grouped NOC ${referenceNumber}: ${matching.length} applications`,
          );
        });

        if (!result) {
          throw new APIERR(500, "NOC generation did not return a record");
        }

        return result;
      } catch (error) {
        if (error.code !== 11000 || attempt === 3) {
          throw error;
        }
      } finally {
        await session.endSession();
      }
    }
  } finally {
    await cleanupOrphanDriveFiles(savedDriveFileIds);
  }
};

const generateNoc = async ({ applicationId, generatedBy }) => {
  return generateGroupedNoc({
    applicationId,
    generatedBy,
  });
};

const generateBulkNoc = async ({ applicationIds, generatedBy }) => {
  if (!Array.isArray(applicationIds) || !applicationIds.length) {
    throw new APIERR(
      HTTP_STATUS.BAD_REQUEST,
      "applicationIds must be a non-empty array",
    );
  }

  validateObjectId(generatedBy, "Invalid SPOC user ID");

  const ids = [...new Set(applicationIds.map(String))];

  ids.forEach((id) => validateObjectId(id, `Invalid application ID: ${id}`));

  const groups = new Map();
  const skipped = [];

  for (const applicationId of ids) {
    try {
      const noc = await generateNoc({
        applicationId,
        generatedBy,
      });

      const key = noc.groupKey || noc.referenceNumber;

      groups.set(key, noc);
    } catch (error) {
      skipped.push({
        applicationId,
        reason: error.message,
      });
    }
  }

  const result = [];

  for (const noc of groups.values()) {
    const nocs = await NOC.find(
      noc.groupKey
        ? {
            groupKey: noc.groupKey,
          }
        : {
            referenceNumber: noc.referenceNumber,
          },
    );

    result.push({
      referenceNumber: noc.referenceNumber,

      department: noc.department,

      organisation: noc.organisation,

      applicationIds: nocs.map((item) => String(item.application)),

      nocs,
    });
  }

  return {
    groups: result,
    skipped,
  };
};

const regenerateNoc = async ({ applicationId, generatedBy }) => {
  validateObjectId(applicationId, "Invalid application ID");

  validateObjectId(generatedBy, "Invalid SPOC user ID");

  const noc = await NOC.findOne({
    application: applicationId,
  });

  if (noc && !noc.groupKey) {
    return regenerateLegacyNoc({
      applicationId,
      generatedBy,
    });
  }

  return generateGroupedNoc({
    applicationId,
    generatedBy,
    regenerate: true,
  });
};

function patchApplicationService(source) {
  if (source.includes("const generateGroupedNoc =")) {
    throw new Error("Grouped NOC service is already installed");
  }

  if (
    !source.includes("const dateKey =") ||
    !source.includes("const dateRange =")
  ) {
    throw new Error("Expected dateKey and dateRange helpers are missing");
  }

  const start = source.indexOf("export const generateNoc =");

  const end = source.indexOf("export const regenerateNoc =");

  if (start === -1 || end === -1 || end <= start) {
    throw new Error("Unable to locate NOC generation functions");
  }

  const groupedSource =
    `const generateGroupedNoc = ${generateGroupedNoc.toString()};\n\n` +
    `export const generateNoc = ${generateNoc.toString()};\n\n` +
    `export const generateBulkNoc = ${generateBulkNoc.toString()};\n\n`;

  source = source.slice(0, start) + groupedSource + source.slice(end);

  source = replaceOnce(
    source,
    "export const regenerateNoc =",
    "const regenerateLegacyNoc =",
  );

  source = replaceOnce(
    source,
    "// Get NOC by application",
    `export const regenerateNoc = ${regenerateNoc.toString()};\n\n// Get NOC by application`,
  );

  return source;
}

function patchNocModel(source) {
  if (!source.includes("groupKey:")) {
    source = replaceOnce(
      source,
      "    organisationDraftError: {",
      `    groupKey: {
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
    },
    dispatchStartedAt: {
      type: Date,
      default: null,
    },
    organisationDraftError: {`,
    );
  }

  if (!source.includes("unique_noc_group_anchor")) {
    source = replaceOnce(
      source,
      'export const NOC = mongoose.model("NOC", nocSchema);',
      `nocSchema.index(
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

export const NOC = mongoose.model("NOC", nocSchema);`,
    );
  }

  return source;
}

function patchPdfService(source) {
  if (source.includes("application.mixedAcademicDetails")) {
    return source;
  }

  const oldParagraph = [
    '              `from the present ${yearText ? `${yearText} ` : ""}` +',
    "              `(${semesterText}, ${batch} Batch), Department of ${department}, ` +",
  ].join("\n");

  const newParagraph = [
    "              (application.mixedAcademicDetails",
    "                ? `from different semesters, Department of ${department}, `",
    '                : `from the present ${yearText ? `${yearText} ` : ""}(${semesterText}, ${batch} Batch), Department of ${department}, `) +',
  ].join("\n");

  return replaceOnce(source, oldParagraph, newParagraph);
}

function patchAdminService(source) {
  if (source.includes("groupAnchor: true")) {
    return source;
  }

  const original = "    const ccEmails = getNOCCcEmails(application);";

  const replacement = `${original}

    if (noc.groupKey) {
      const anchor = await NOC.findOneAndUpdate(
        {
          groupKey: noc.groupKey,
          groupAnchor: true,
          status: "generated",
          dispatchStartedAt: null,
        },
        {
          $set: {
            dispatchStartedAt: new Date(),
          },
        },
        {
          new: true,
        },
      );

      if (!anchor) {
        const frozen = await NOC.findOne({
          groupKey: noc.groupKey,
          groupAnchor: true,
          status: "generated",
          dispatchStartedAt: {
            $ne: null,
          },
        });

        if (!frozen) {
          throw new APIERR(
            409,
            "NOC group is unavailable for dispatch",
          );
        }
      }

      const fresh = await NOC.findById(
        noc._id,
      );

      if (
        !fresh ||
        fresh.status !== "generated"
      ) {
        throw new APIERR(
          409,
          "NOC changed during dispatch",
        );
      }

      Object.assign(
        noc,
        fresh.toObject(),
      );
    }`;

  return replaceOnce(source, original, replacement);
}

function patchApplicationModel(source) {
  if (
    /studentApplicationSchema\.index\(\{\s*organisation:\s*1,\s*status:\s*1,\s*tentativeStartDate:\s*1,\s*tentativeEndDate:\s*1,?\s*\}\)/.test(
      source,
    )
  ) {
    return source;
  }

  return replaceOnce(
    source,
    "export const StudentApplication =",
    `studentApplicationSchema.index({
  organisation: 1,
  status: 1,
  tentativeStartDate: 1,
  tentativeEndDate: 1,
});

export const StudentApplication =`,
  );
}

function validateJavaScript(source, fileName) {
  try {
    execFileSync(process.execPath, ["--input-type=module", "--check"], {
      input: source,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
    });
  } catch (error) {
    throw new Error(
      `Syntax validation failed for ${fileName}\n${error.stderr || error.message}`,
    );
  }
}

function main() {
  const applicationService = path.join(
    ROOT,
    "services",
    "spoc",
    "application.service.js",
  );

  const nocModel = path.join(ROOT, "models", "noc.models.js");

  const pdfService = path.join(ROOT, "services", "noc", "noc.service.js");

  const applicationModel = path.join(
    ROOT,
    "models",
    "studentApplication.models.js",
  );

  const adminService = path.join(
    ROOT,
    "services",
    "admin",
    "admin.noc.service.js",
  );

  const targets = [
    {
      file: applicationService,
      patch: patchApplicationService,
    },
    {
      file: nocModel,
      patch: patchNocModel,
    },
    {
      file: pdfService,
      patch: patchPdfService,
    },
    {
      file: adminService,
      patch: patchAdminService,
    },
    {
      file: applicationModel,
      patch: patchApplicationModel,
    },
  ];

  console.log("\nChecking required files...\n");

  for (const { file } of targets) {
    if (!fs.existsSync(file)) {
      throw new Error(`Required file not found: ${file}`);
    }

    console.log(`Found: ${path.relative(ROOT, file)}`);
  }

  console.log("\nPreparing source code updates...\n");

  const updates = targets.map(({ file, patch }) => {
    const original = fs.readFileSync(file, "utf8");

    let updated;

    try {
      updated = patch(original);
    } catch (error) {
      throw new Error(
        `Unable to patch ${path.relative(ROOT, file)}: ${error.message}`,
      );
    }

    validateJavaScript(updated, path.relative(ROOT, file));

    console.log(`Syntax validated: ${path.relative(ROOT, file)}`);

    return {
      file,
      original,
      updated,
    };
  });

  const backupDirectory = path.join(
    ROOT,
    "noc-backup",
    new Date().toISOString().replace(/[:.]/g, "-"),
  );

  console.log("\nCreating backups...\n");

  for (const item of updates) {
    const relativePath = path.relative(ROOT, item.file);

    const backupPath = path.join(backupDirectory, relativePath);

    fs.mkdirSync(path.dirname(backupPath), {
      recursive: true,
    });

    fs.writeFileSync(backupPath, item.original, "utf8");

    console.log(`Backup created: ${relativePath}`);
  }

  console.log("\nApplying grouped NOC updates...\n");

  try {
    for (const item of updates) {
      if (item.original === item.updated) {
        console.log(`Already up to date: ${path.relative(ROOT, item.file)}`);

        continue;
      }

      fs.writeFileSync(item.file, item.updated, "utf8");

      console.log(`Updated: ${path.relative(ROOT, item.file)}`);
    }
  } catch (error) {
    console.error("\nUpdate failed. Restoring original files...");

    for (const item of updates) {
      fs.writeFileSync(item.file, item.original, "utf8");
    }

    throw error;
  }

  console.log("\n==========================================");

  console.log("Grouped NOC implementation applied successfully.");

  console.log("==========================================\n");

  console.log(`Backup directory: ${backupDirectory}`);

  console.log("All updated files passed JavaScript syntax validation.");

  console.log("Existing TPO application service remains unchanged.");

  console.log(
    "\nRestart your backend after ensuring database indexes are created.\n",
  );
}

try {
  main();
} catch (error) {
  console.error("\nUnable to update NOC implementation:", error.message);

  process.exitCode = 1;
}

try {
  main();
} catch (error) {
  console.error("\nUnable to update NOC implementation:", error.message);

  process.exitCode = 1;
}
