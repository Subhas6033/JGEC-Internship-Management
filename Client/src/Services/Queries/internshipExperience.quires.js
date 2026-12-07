import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getPendingExperiences,
  submitInternshipExperience,
} from "../Documents/internshipExperience.api";

export const internshipExperienceKeys = {
  all: ["internshipExperience"],
  pending: (studentId) => ["internshipExperience", studentId],
};

export const usePendingExperiences = (studentId) => {
  return useQuery({
    queryKey: internshipExperienceKeys.pending(studentId),
    queryFn: getPendingExperiences,
    enabled: Boolean(studentId),
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    refetchInterval: 60 * 1000,
    refetchIntervalInBackground: false,
  });
};

export const useSubmitExperience = (studentId) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: submitInternshipExperience,
    retry: false,
    onSuccess: (_, variables) => {
      queryClient.setQueryData(
        internshipExperienceKeys.pending(studentId),

        (previousData) => {
          if (!previousData) {
            return previousData;
          }
          return {
            ...previousData,
            data: previousData.data.filter(
              (application) => application._id !== variables.applicationId,
            ),
          };
        },
      );
      queryClient.invalidateQueries({
        queryKey: internshipExperienceKeys.pending(studentId),
      });
      queryClient.invalidateQueries({
        queryKey: ["studentDashboard"],
      });
    },
    onError: (error) => {
      if (error?.status === 409) {
        queryClient.invalidateQueries({
          queryKey: internshipExperienceKeys.pending(studentId),
        });
      }
    },
  });
};
