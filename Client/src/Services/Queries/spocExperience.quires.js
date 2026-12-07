import { useQuery, useMutation } from "@tanstack/react-query";
import {
  getSpocExperienceCertificates,
  getSpocExperienceCertificatePdf,
} from "../Application/spocExperience.api";
import { getApiData } from "../Application/spocApplication.api";

export const useSpocExperienceCertificates = () => {
  return useQuery({
    queryKey: ["spocExperienceCertificates"],
    queryFn: async () => {
      const response = await getSpocExperienceCertificates();
      const data = getApiData(response);
      if (Array.isArray(data)) {
        return data;
      }
      return Array.isArray(data?.certificates) ? data.certificates : [];
    },
    staleTime: 30 * 1000,
    retry: 1,
  });
};

export const useSpocExperienceCertificatePdf = () => {
  return useMutation({
    mutationFn: async ({ certificateId, download = false }) => {
      const response = await getSpocExperienceCertificatePdf(
        certificateId,
        download,
      );
      const blob = response?.data instanceof Blob ? response.data : response;
      if (!(blob instanceof Blob) || blob.size === 0) {
        throw new Error("Invalid certificate PDF");
      }
      return new Blob([blob], {
        type: "application/pdf",
      });
    },
  });
};
