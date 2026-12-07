import { apiClient } from "../api/apiClient";

export const getSpocExperienceCertificates = () => {
  return apiClient.get("/spoc/experience-certificates");
};

export const getSpocExperienceCertificatePdf = (
  certificateId,
  download = false,
) => {
  if (!certificateId) {
    throw new Error("Certificate ID is required");
  }

  return apiClient.get(`/spoc/experience-certificates/${certificateId}/pdf`, {
    responseType: "blob",
    params: {
      download,
    },
  });
};
