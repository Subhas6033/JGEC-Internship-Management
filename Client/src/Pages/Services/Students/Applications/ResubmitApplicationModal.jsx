import { useEffect, useState } from "react";
import { AlertCircle, Send } from "lucide-react";
import { Button, Modal } from "../../../../Components";
import { useResubmitStudentApplication } from "../../../../Services/Queries/studentApplication.queries";

const TYPE_OPTIONS = [
  ["summer", "Summer Internship"],
  ["winter", "Winter Internship"],
  ["semester", "Semester Internship"],
  ["fulltime", "Full-time Internship"],
  ["others", "Others"],
];
const MODE_OPTIONS = [
  ["onsite", "On-site"],
  ["hybrid", "Hybrid"],
  ["remote", "Remote"],
];
const ALL_FIELDS = [
  "tentativeStartDate",
  "tentativeEndDate",
  "tentativeWorkLocations",
  "organisationsEmployye",
  "designation",
  "modeOfInternship",
  "internshipType",
];
const FIELD_LABELS = {
  tentativeStartDate: "Start date",
  tentativeEndDate: "End date",
  tentativeWorkLocations: "Work locations",
  organisationsEmployye: "Apply to (contact person)",
  designation: "Internship role",
  modeOfInternship: "Mode of internship",
  internshipType: "Internship type",
};
const dateValue = (value) => {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
};

export default function ResubmitApplicationModal({ application, open, onClose }) {
  const [values, setValues] = useState({});
  const [error, setError] = useState("");
  const { mutateAsync, isPending } = useResubmitStudentApplication();
  const requestedFields = Array.isArray(application?.updateRequiredFields) &&
    application.updateRequiredFields.length
    ? application.updateRequiredFields
    : ALL_FIELDS;

  useEffect(() => {
    if (!open || !application) return;
    setError("");
    const locations = application.workLocations || application.tentativeWorkLocations || [];
    setValues({
      tentativeStartDate: dateValue(application.startDate || application.tentativeStartDate),
      tentativeEndDate: dateValue(application.endDate || application.tentativeEndDate),
      tentativeWorkLocations: Array.isArray(locations) ? locations.join("\n") : String(locations),
      organisationsEmployye: application.employee || application.organisationsEmployye || "",
      designation: application.designation || application.role || "",
      modeOfInternship: application.modeOfInternship || application.mode || "",
      internshipType: application.internshipType || application.type || "",
    });
  }, [open, application]);

  const setField = (field, value) =>
    setValues((current) => ({ ...current, [field]: value }));

  const submit = async (event) => {
    event.preventDefault();
    const applicationId = application?._id || application?.id;
    if (!applicationId) return;
    setError("");
    if (
      requestedFields.includes("tentativeStartDate") &&
      requestedFields.includes("tentativeEndDate") &&
      values.tentativeEndDate < values.tentativeStartDate
    ) {
      setError("End date must be on or after the start date.");
      return;
    }
    const payload = {};
    requestedFields.forEach((field) => {
      payload[field] = values[field];
    });
    if (requestedFields.includes("tentativeWorkLocations")) {
      payload.tentativeWorkLocations = String(values.tentativeWorkLocations || "")
        .split(/\r?\n/)
        .map((location) => location.trim())
        .filter(Boolean);
    }
    try {
      await mutateAsync({ applicationId, updates: payload });
      onClose();
    } catch (submitError) {
      setError(
        submitError?.response?.data?.message ||
          submitError?.message ||
          "Unable to resubmit your application. Please try again.",
      );
    }
  };

  const inputClass = "mt-1.5 h-11 w-full rounded-lg border border-border bg-white px-3 text-sm text-ink outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/15";

  return (
    <Modal
      open={open}
      onClose={isPending ? undefined : onClose}
      title="Update and resubmit"
      description={`The ${application?.updateRequiredBy === "spoc" ? "SPOC" : "TPO"} requested these changes. Only the selected fields can be edited.`}
      size="lg"
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {requestedFields.map((field) => (
            <label key={field} className={`block text-sm font-medium text-ink ${field === "tentativeWorkLocations" ? "sm:col-span-2" : ""}`}>
              {FIELD_LABELS[field] || field}
              {field === "tentativeWorkLocations" ? (
                <textarea
                  required
                  rows={3}
                  value={values[field] || ""}
                  onChange={(event) => setField(field, event.target.value)}
                  placeholder="One location per line"
                  className="mt-1.5 w-full rounded-lg border border-border bg-white px-3 py-2.5 text-sm text-ink outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/15"
                />
              ) : field === "modeOfInternship" || field === "internshipType" ? (
                <select required value={values[field] || ""} onChange={(event) => setField(field, event.target.value)} className={inputClass}>
                  <option value="">Select an option</option>
                  {(field === "modeOfInternship" ? MODE_OPTIONS : TYPE_OPTIONS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              ) : (
                <input
                  required
                  type={field === "tentativeStartDate" || field === "tentativeEndDate" ? "date" : "text"}
                  maxLength={200}
                  value={values[field] || ""}
                  onChange={(event) => setField(field, event.target.value)}
                  className={inputClass}
                />
              )}
            </label>
          ))}
        </div>

        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            <AlertCircle size={17} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose} disabled={isPending}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={isPending} className="bg-brand-700 text-white hover:bg-brand-800">
            <Send size={15} />
            {isPending ? "Resubmitting..." : "Resubmit application"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
