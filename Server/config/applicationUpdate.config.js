export const APPLICATION_UPDATE_FIELDS = Object.freeze({
  tentativeStartDate: "Start date",
  tentativeEndDate: "End date",
  tentativeWorkLocations: "Work locations",
  organisationsEmployye: "Apply to (contact person)",
  designation: "Internship role",
  modeOfInternship: "Mode of internship",
  internshipType: "Internship type",
});

export const normalizeApplicationUpdateFields = (fields) => {
  if (!Array.isArray(fields)) return [];

  return [...new Set(fields)].filter((field) =>
    Object.prototype.hasOwnProperty.call(APPLICATION_UPDATE_FIELDS, field),
  );
};
