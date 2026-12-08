import {
  getSpocExperienceCertificates,
  getSpocExperienceCertificatePdf,
  getSpocInterviewCertificatePdf,
} from "./internshipExperience.service.js";
import { asyncHandler, APIRES } from "../../utils/helper.utils.js";
import { HTTP_STATUS } from "../../config/httpConfig.config.js";

// Get uploaded experience certificates
export const getSpocExperienceCertificatesController = asyncHandler(
  async (req, res) => {
    const certificates = await getSpocExperienceCertificates({
      department: req.user.department,
    });

    return res
      .status(HTTP_STATUS.OK)
      .json(
        new APIRES(
          HTTP_STATUS.OK,
          certificates,
          "Experience certificates fetched successfully",
        ),
      );
  },
);

// View or download certificate PDF
export const getSpocExperienceCertificatePdfController = asyncHandler(
  async (req, res) => {
    const { certificateId } = req.params;
    const { pdfBuffer, fileName } = await getSpocExperienceCertificatePdf({
      certificateId,
      department: req.user.department,
    });
    const safeFileName = String(fileName).replace(/[^a-zA-Z0-9._-]/g, "_");
    const disposition = req.query.download === "true" ? "attachment" : "inline";
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `${disposition}; filename="${safeFileName}"`,
    );
    res.setHeader("Content-Length", pdfBuffer.length);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.status(HTTP_STATUS.OK).send(pdfBuffer);
  },
);

export const getSpocInterviewCertificatePdfController = asyncHandler(
  async (req, res) => {
    const { pdfBuffer, fileName } = await getSpocInterviewCertificatePdf({
      certificateId: req.params.certificateId,
      department: req.user.department,
    });
    const safeFileName = String(fileName).replace(/[^a-zA-Z0-9._-]/g, "_");
    const disposition = req.query.download === "true" ? "attachment" : "inline";
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `${disposition}; filename="${safeFileName}"`);
    res.setHeader("Content-Length", pdfBuffer.length);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.status(HTTP_STATUS.OK).send(pdfBuffer);
  },
);
