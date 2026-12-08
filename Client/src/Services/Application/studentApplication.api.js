import { apiClient } from "../api/apiClient";

const submitStudentApplication = (applicationData) =>
  apiClient.post("/application/students/apply", applicationData);

const getStudentApplications = ({
  search = "",
  status = "all",
  type = "all",
  sort = "newest",
} = {}) =>
  apiClient.get("/application/students/getapplications", {
    params: {
      search: search.trim() || undefined,
      status: status !== "all" ? status : undefined,
      type: type !== "all" ? type : undefined,
      sort,
    },
  });

const getStudentApplicationById = (applicationId) => {
  if (!applicationId) {
    throw new Error("Application ID is required");
  }

  return apiClient.get(`/application/students/${applicationId}`);
};

const withdrawStudentApplication = (applicationId) => {
  if (!applicationId) {
    throw new Error("Application ID is required");
  }

  return apiClient.patch(`/application/students/${applicationId}/withdraw`);
};

const resubmitStudentApplication = (applicationId, updates) => {
  if (!applicationId) throw new Error("Application ID is required");
  return apiClient.patch(`/applications/${applicationId}/resubmit`, updates);
};

export {
  submitStudentApplication,
  getStudentApplications,
  getStudentApplicationById,
  withdrawStudentApplication,
  resubmitStudentApplication,
};
