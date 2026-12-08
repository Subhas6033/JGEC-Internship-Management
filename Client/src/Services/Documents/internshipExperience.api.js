import { apiClient } from "../api/apiClient";
const BASE_URL = "/student/internship-experience";

export const getPendingExperiences = () => {
  return apiClient.get(`${BASE_URL}/pending`);
};

export const submitInternshipExperience = ({
  applicationId,
  experience,
  skills,
  rating,
  file,
  interviewCertificate,
}) => {
  const formData = new FormData();

  formData.append("experience", experience);

  formData.append("skills", skills);

  formData.append("rating", String(rating));

  formData.append("experienceLetter", file);
  formData.append("interviewCertificate", interviewCertificate);
  formData.append("guidelineAcknowledged", "true");

  return apiClient.post(`${BASE_URL}/${applicationId}`, formData, {
    timeout: 120000,
  });
};
