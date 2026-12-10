import { useState } from "react";
import { useForm } from "react-hook-form";
import {
  Building2,
  CalendarDays,
  BriefcaseBusiness,
  FileUp,
  FileText,
  LoaderCircle,
  GraduationCap,
  AlertCircle,
  ChevronDown,
  ExternalLink,
  BookOpenCheck,
} from "lucide-react";
import { Modal, Button } from "../../../../Components/index";
import { useSubmitExperience } from "../../../../Services/Queries/internshipExperience.quires";

const MAX_FILE_SIZE = 5 * 1024 * 1024;

const formatDate = (value) => {
  if (!value) {
    return "Not specified";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Not specified";
  }

  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeZone: "Asia/Kolkata",
  }).format(date);
};

/* ---------- UI-only class tokens (no logic) ---------- */
const inputClassName = `
  block w-full rounded-lg
  border border-border
  bg-background
  px-3 py-2.5
  text-sm text-foreground
  outline-none
  transition-colors duration-200
  placeholder:text-muted-foreground/70
  focus:border-emerald-600
  focus:ring-2
  focus:ring-emerald-600/15
  disabled:cursor-not-allowed
  disabled:bg-muted/40
  disabled:opacity-60
`;

const errorInputClassName = `
  !border-red-400
  hover:!border-red-400
  focus:!border-red-500
  focus:!ring-red-500/15
`;

// Same height for single-line fields so Skills and Rating line up.
const fieldHeightClassName = "h-11";
const labelClassName = "text-sm font-semibold text-foreground";
const errorTextClassName = "text-xs font-medium text-red-600";
// "!" keeps the green colors even if the shared Button sets its own variant colors.
const primaryButtonClassName =
  "w-full !bg-emerald-700 !text-white shadow-sm hover:!bg-emerald-800 " +
  "sm:w-auto sm:min-w-40";
const outlineButtonClassName =
  "w-full !border-emerald-700 !bg-transparent !text-emerald-700 " +
  "hover:!bg-emerald-50 sm:w-auto sm:min-w-28";
const removeButtonClassName =
  "shrink-0 !text-red-600 hover:!bg-red-100 hover:!text-red-700";

const InternshipExperienceModal = ({
  application,
  studentId,
  onClose,
  onSuccess,
}) => {
  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState("");
  const [interviewCertificate, setInterviewCertificate] = useState(null);
  const [interviewCertificateError, setInterviewCertificateError] =
    useState("");
  const [guidelineOpened, setGuidelineOpened] = useState(false);
  const [guidelineReviewed, setGuidelineReviewed] = useState(false);
  const guidelineUrl = `${import.meta.env.BASE_URL}guidelines/Industrial Internship Report Format.pdf`;
  const {
    register,
    handleSubmit,
    watch,

    formState: { errors },
  } = useForm({
    defaultValues: {
      experience: "",
      skills: "",
      rating: "",
    },
  });

  const mutation = useSubmitExperience(studentId);
  const isSubmitting = mutation.isPending;
  const experience = watch("experience") || "";

  const handleFileChange = (event) => {
    const selectedFile = event.target.files?.[0];

    setFileError("");
    if (!selectedFile) {
      setFile(null);
      return;
    }
    if (selectedFile.type !== "application/pdf") {
      setFile(null);
      setFileError("Please select a PDF file.");
      event.target.value = "";
      return;
    }

    if (selectedFile.size > MAX_FILE_SIZE) {
      setFile(null);
      setFileError("File size must not exceed 5 MB.");
      event.target.value = "";
      return;
    }
    setFile(selectedFile);
  };

  const handleInterviewCertificateChange = (event) => {
    const selectedFile = event.target.files?.[0];
    setInterviewCertificateError("");
    if (!selectedFile) {
      setInterviewCertificate(null);
      return;
    }
    if (selectedFile.type !== "application/pdf") {
      setInterviewCertificate(null);
      setInterviewCertificateError("Please select a PDF file.");
      event.target.value = "";
      return;
    }
    if (selectedFile.size > MAX_FILE_SIZE) {
      setInterviewCertificate(null);
      setInterviewCertificateError("File size must not exceed 5 MB.");
      event.target.value = "";
      return;
    }
    setInterviewCertificate(selectedFile);
  };

  const onSubmit = handleSubmit(async (values) => {
    if (isSubmitting) {
      return;
    }

    if (!file) {
      setFileError("Please upload your experience letter.");
      return;
    }

    if (!interviewCertificate) {
      setInterviewCertificateError(
        "Please upload your interview experience certificate.",
      );
      return;
    }

    if (!guidelineOpened || !guidelineReviewed) {
      setInterviewCertificateError(
        "Open and review the certificate guidelines before submitting.",
      );
      return;
    }

    try {
      await mutation.mutateAsync({
        applicationId: application._id,
        experience: values.experience.trim(),
        skills: values.skills.trim(),
        rating: Number(values.rating),
        file,
        interviewCertificate,
      });

      onSuccess?.();
    } catch (err) {
      console.log("Something went wrong", err?.message);
    }
  });

  const handleClose = () => {
    if (!isSubmitting) {
      onClose();
    }
  };

  return (
    <Modal
      open
      title="Internship Completion"
      description="Complete your internship records by sharing your experience."
      size="xl"
      onClose={handleClose}
      closeOnBackdrop={false}
      closeOnEscape={!isSubmitting}
      showCloseButton={!isSubmitting}
      className="max-h-[94dvh]"
    >
      <form
        onSubmit={onSubmit}
        noValidate
        className="flex max-h-[calc(94dvh-120px)] min-h-0 flex-col"
      >
        {/* Scrollable Content */}
        <div
          className="
    min-h-0 flex-1 space-y-4
    overflow-y-auto overscroll-contain
    p-1 pr-3
    [scrollbar-color:#cbd5e1_transparent]
    scrollbar-thin
  "
        >
          {/* Internship Details */}
          <div className="overflow-hidden rounded-xl border border-border bg-muted/30">
            <div className="flex items-start gap-3 p-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Building2 size={20} strokeWidth={1.8} />
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-muted-foreground">
                  Internship Organisation
                </p>

                <h3 className="mt-0.5 text-sm font-semibold leading-5 text-foreground sm:text-base">
                  {application.organisation?.organisationName ||
                    "Internship Organisation"}
                </h3>

                <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground sm:text-sm">
                  <BriefcaseBusiness size={14} className="shrink-0" />

                  <span>{application.designation}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/40 px-4 py-2.5">
              <div className="flex items-center gap-2 text-xs text-muted-foreground sm:text-sm">
                <CalendarDays size={15} className="shrink-0 text-primary" />

                <span>
                  {formatDate(application.tentativeStartDate)}

                  {" – "}

                  {formatDate(application.tentativeEndDate)}
                </span>
              </div>

              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                Internship ended
              </span>
            </div>
          </div>

          {/* Internship Experience */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="internship-experience" className={labelClassName}>
                Internship Experience
                <span className="ml-1 text-red-500">*</span>
              </label>

              <span className="text-xs tabular-nums text-muted-foreground">
                {experience.length}/3000
              </span>
            </div>

            <textarea
              id="internship-experience"
              rows={4}
              maxLength={3000}
              disabled={isSubmitting}
              placeholder="Describe your responsibilities, projects, achievements and overall learning experience..."
              className={`
    ${inputClassName}
    h-32 min-h-28
    resize-y leading-6
    ${errors.experience ? errorInputClassName : ""}
  `}
              {...register("experience", {
                validate: (value) =>
                  value.trim().length >= 20 ||
                  "Please enter at least 20 characters.",
              })}
            />

            {errors.experience && (
              <p className={errorTextClassName}>{errors.experience.message}</p>
            )}
          </div>

          {/* Skills and Rating */}
          <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
            {/* Skills Learned */}
            <div className="space-y-1.5">
              <label htmlFor="internship-skills" className={labelClassName}>
                Skills Learned
                <span className="ml-1 text-red-500">*</span>
              </label>

              <input
                id="internship-skills"
                type="text"
                maxLength={500}
                disabled={isSubmitting}
                placeholder="React.js, Node.js, Git..."
                className={`
                ${inputClassName}
                ${fieldHeightClassName}
                ${errors.skills ? errorInputClassName : ""}
              `}
                {...register("skills", {
                  validate: (value) =>
                    Boolean(value.trim()) ||
                    "Please enter the skills you learned.",
                })}
              />

              {errors.skills ? (
                <p className={errorTextClassName}>{errors.skills.message}</p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Separate multiple skills with commas.
                </p>
              )}
            </div>

            {/* Internship Rating */}
            <div className="space-y-1.5">
              <label htmlFor="internship-rating" className={labelClassName}>
                Internship Rating
                <span className="ml-1 text-red-500">*</span>
              </label>

              <div className="relative">
                <select
                  id="internship-rating"
                  disabled={isSubmitting}
                  className={`
                  ${inputClassName}
                  ${fieldHeightClassName}
                  cursor-pointer appearance-none pr-10
                  ${errors.rating ? errorInputClassName : ""}
                `}
                  {...register("rating", {
                    required: "Please select an internship rating.",
                  })}
                >
                  <option value="">Select your rating</option>
                  <option value="5">5 - Excellent</option>
                  <option value="4">4 - Very Good</option>
                  <option value="3">3 - Good</option>
                  <option value="2">2 - Fair</option>
                  <option value="1">1 - Poor</option>
                </select>

                <ChevronDown
                  size={18}
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                />
              </div>

              {errors.rating && (
                <p className={errorTextClassName}>{errors.rating.message}</p>
              )}
            </div>
          </div>

          {/* Experience Letter */}
          <div className="space-y-1.5">
            <label htmlFor="experience-letter" className={labelClassName}>
              Internship Experience Certificate
              <span className="ml-1 text-red-500">*</span>
            </label>

            <label
              htmlFor="experience-letter"
              className={`
              flex items-center gap-3
              rounded-xl border-2 border-dashed
              px-4 py-3
              transition-all duration-200
              ${
                fileError
                  ? "border-red-300 bg-red-50/40"
                  : "border-border bg-muted/20"
              }
              ${
                isSubmitting
                  ? "cursor-not-allowed opacity-60"
                  : "cursor-pointer hover:border-primary/60 hover:bg-primary/5"
              }
              ${file ? "hidden" : ""}
            `}
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <FileUp size={20} strokeWidth={1.8} />
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold leading-5 text-foreground">
                  Upload internship experience certificate
                </p>

                <p className="text-xs text-muted-foreground">
                  PDF format only · Maximum 5 MB
                </p>
              </div>

              <span className="hidden rounded-md border border-emerald-700 bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white sm:block">
                Browse
              </span>

              <input
                id="experience-letter"
                type="file"
                accept="application/pdf,.pdf"
                disabled={isSubmitting}
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>

            {/* Selected File */}
            {file && (
              <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                  <FileText size={20} />
                </div>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-emerald-900">
                    {file.name}
                  </p>

                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-emerald-700">
                    <span>{(file.size / 1024).toFixed(2)} KB</span>

                    <span>•</span>

                    <span>Ready to upload</span>
                  </div>
                </div>

                <Button
                  variant="ghost"
                  size="sm"
                  disabled={isSubmitting}
                  className={removeButtonClassName}
                  onClick={() => {
                    setFile(null);

                    const input = document.getElementById("experience-letter");

                    if (input) {
                      input.value = "";
                    }
                  }}
                >
                  Remove
                </Button>
              </div>
            )}

            {fileError && (
              <p role="alert" className={errorTextClassName}>
                {fileError}
              </p>
            )}
          </div>

          {/* Interview Experience Certificate */}
          <div className="space-y-2 rounded-xl border border-primary/20 bg-primary/5 p-4">
            <div>
              <label
                htmlFor="interview-experience-certificate"
                className={labelClassName}
              >
                Internship Report Certificate
                <span className="ml-1 text-red-500">*</span>
              </label>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                Upload the certificate following the required format in the
                guideline.
              </p>
            </div>

            <a
              href={guidelineUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                setGuidelineOpened(true);
                setGuidelineReviewed(false);
              }}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-primary/30 bg-white px-3 py-2 text-sm font-semibold text-primary transition-colors hover:bg-primary/10"
            >
              <BookOpenCheck size={17} />
              Open certificate guideline PDF
              <ExternalLink size={14} />
            </a>

            {guidelineOpened && (
              <label className="flex items-start gap-2 text-xs leading-5 text-foreground">
                <input
                  type="checkbox"
                  checked={guidelineReviewed}
                  disabled={isSubmitting}
                  onChange={(event) =>
                    setGuidelineReviewed(event.target.checked)
                  }
                  className="mt-1 accent-emerald-700"
                />
                I have opened and reviewed the guideline and prepared the
                certificate accordingly.
              </label>
            )}

            <label
              htmlFor="interview-experience-certificate"
              className={`flex cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed px-4 py-3 transition-colors ${
                interviewCertificateError
                  ? "border-red-300 bg-red-50/40"
                  : "border-border bg-white hover:border-primary/60 hover:bg-primary/5"
              } ${isSubmitting ? "cursor-not-allowed opacity-60" : ""}`}
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <FileUp size={20} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-foreground">
                  Upload internship report certificate
                </p>
                <p className="text-xs text-muted-foreground">
                  PDF format only · Maximum 5 MB
                </p>
              </div>
              <span className="rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white">
                Browse
              </span>
              <input
                id="interview-experience-certificate"
                type="file"
                accept="application/pdf,.pdf"
                disabled={isSubmitting}
                onChange={handleInterviewCertificateChange}
                className="sr-only"
              />
            </label>

            {interviewCertificate && (
              <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                <FileText size={20} className="shrink-0 text-emerald-700" />
                <p className="min-w-0 flex-1 truncate text-sm font-medium text-emerald-900">
                  {interviewCertificate.name}
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={isSubmitting}
                  className={removeButtonClassName}
                  onClick={() => {
                    setInterviewCertificate(null);
                    const input = document.getElementById(
                      "interview-experience-certificate",
                    );
                    if (input) input.value = "";
                  }}
                >
                  Remove
                </Button>
              </div>
            )}
            {interviewCertificateError && (
              <p role="alert" className={errorTextClassName}>
                {interviewCertificateError}
              </p>
            )}
          </div>

          {/* Submission Error */}
          {mutation.isError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3"
            >
              <AlertCircle size={17} className="mt-0.5 shrink-0 text-red-600" />

              <p className="text-sm leading-5 text-red-700">
                {mutation.error.message ||
                  "Unable to submit internship experience."}
              </p>
            </div>
          )}

          {/* Privacy Information */}
          <div className="flex items-start gap-2 rounded-lg bg-muted/40 px-3 py-2.5">
            <GraduationCap
              size={16}
              className="mt-0.5 shrink-0 text-muted-foreground"
            />

            <p className="text-xs leading-5 text-muted-foreground">
              Your internship experience and both certificates will be stored in
              the institutional records and associated with this internship
              application.
            </p>
          </div>
        </div>

        {/* Fixed Modal Footer */}
        <div className="mt-3 flex shrink-0 flex-col-reverse gap-2 border-t border-border bg-background pt-4 sm:flex-row sm:items-center sm:justify-end sm:gap-3">
          <Button
            variant="outline"
            onClick={handleClose}
            disabled={isSubmitting}
            className={outlineButtonClassName}
          >
            Cancel
          </Button>

          <Button
            type="submit"
            disabled={isSubmitting}
            className={primaryButtonClassName}
          >
            {isSubmitting && (
              <LoaderCircle size={16} className="animate-spin" />
            )}

            {isSubmitting ? "Submitting..." : "Submit Experience"}
          </Button>
        </div>
      </form>
    </Modal>
  );
};

export default InternshipExperienceModal;
