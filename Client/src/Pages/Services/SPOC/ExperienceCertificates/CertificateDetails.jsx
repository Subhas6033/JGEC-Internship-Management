import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Building2,
  GraduationCap,
  CalendarDays,
  Download,
  ExternalLink,
  Star,
  FileText,
  LoaderCircle,
  AlertCircle,
} from "lucide-react";
import { Modal, Button, Card } from "../../../../Components";
import {
  getSpocExperienceCertificatePdf,
  getSpocInterviewCertificatePdf,
} from "../../../../Services/Application/spocExperience.api";

const formatDate = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(date);
};

const DetailItem = ({ icon: Icon, label, value }) => (
  <div className="flex items-start gap-3">
    <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-cream-dark">
      <Icon size={17} className="text-ink-muted" />
    </div>

    <div className="min-w-0">
      <p className="text-xs text-ink-muted">{label}</p>

      <p className="mt-1 wrap-break-word text-sm font-medium text-ink">
        {value || "—"}
      </p>
    </div>
  </div>
);

const CertificateDetails = ({
  certificate,
  open,
  onClose,
  onDownload,
  downloading,
}) => {
  const navigate = useNavigate();
  const [pdfUrl, setPdfUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [interviewPdfUrl, setInterviewPdfUrl] = useState("");
  const [interviewLoading, setInterviewLoading] = useState(false);
  const [interviewError, setInterviewError] = useState("");
  const certificateId = certificate?._id;

  useEffect(() => {
    if (!open || !certificateId) {
      return;
    }
    let cancelled = false;
    let objectUrl = "";
    const loadPdf = async () => {
      setLoading(true);
      setError("");
      setPdfUrl("");

      try {
        const response = await getSpocExperienceCertificatePdf(certificateId);
        const blob = response?.data instanceof Blob ? response.data : response;
        if (!(blob instanceof Blob) || !blob.size) {
          throw new Error("Certificate PDF is not available");
        }
        if (cancelled) return;
        objectUrl = URL.createObjectURL(
          new Blob([blob], {
            type: "application/pdf",
          }),
        );
        setPdfUrl(objectUrl);
      } catch (error) {
        if (!cancelled) {
          setError(error.message || "Failed to load certificate PDF");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    loadPdf();
    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [open, certificateId]);

  useEffect(() => {
    if (!open || !certificateId || !certificate?.interviewCertificate?.fileName) {
      return;
    }
    let cancelled = false;
    let objectUrl = "";
    const loadPdf = async () => {
      setInterviewLoading(true);
      setInterviewError("");
      setInterviewPdfUrl("");
      try {
        const response = await getSpocInterviewCertificatePdf(certificateId);
        const blob = response?.data instanceof Blob ? response.data : response;
        if (!(blob instanceof Blob) || !blob.size) {
          throw new Error("Interview experience certificate is not available");
        }
        if (cancelled) return;
        objectUrl = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
        setInterviewPdfUrl(objectUrl);
      } catch (loadError) {
        if (!cancelled) setInterviewError(loadError.message || "Failed to load PDF");
      } finally {
        if (!cancelled) setInterviewLoading(false);
      }
    };
    loadPdf();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [open, certificateId, certificate?.interviewCertificate?.fileName]);

  if (!certificate) return null;

  const student = certificate.student || {};
  const organisation = certificate.organisation || {};
  const application = certificate.application || {};
  const skills = Array.isArray(certificate.skills)
    ? certificate.skills
    : String(certificate.skills || "")
        .split(",")
        .map((skill) => skill.trim())
        .filter(Boolean);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Internship Experience Certificate"
      description="Review the submitted certificate and internship feedback."
      size="full"
      className="max-w-6xl!"
    >
      <div className="max-h-[75vh] space-y-5 overflow-y-auto">
        <div className="flex flex-col gap-4 rounded-xl border border-border bg-cream-soft p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex size-12 items-center justify-center rounded-full bg-brand-100 text-xl font-bold text-brand-700">
              {student.fullName?.charAt(0).toUpperCase() || "S"}
            </div>

            <div>
              <h3 className="font-semibold text-ink">
                {student.fullName || "Unknown Student"}
              </h3>

              <p className="mt-1 text-xs text-ink-muted">
                {student.rollNumber} · {student.department}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={!application._id}
              onClick={() => {
                onClose();

                navigate(`/spoc/applications/${application._id}`);
              }}
            >
              <ExternalLink size={16} />
              Application
            </Button>

            <Button
              disabled={downloading}
              onClick={() => onDownload(certificate)}
            >
              {downloading ? (
                <LoaderCircle size={16} className="animate-spin" />
              ) : (
                <Download size={16} />
              )}
              Download
            </Button>
          </div>
        </div>

        <div className="grid gap-5 lg:grid-cols-[340px_minmax(0,1fr)]">
          <div className="min-w-0 space-y-4">
            <Card>
              <Card.Header>
                <Card.Title>Internship Details</Card.Title>
              </Card.Header>

              <Card.Content className="space-y-4">
                <DetailItem
                  icon={Building2}
                  label="Organisation"
                  value={organisation.organisationName}
                />

                <DetailItem
                  icon={GraduationCap}
                  label="Designation"
                  value={application.designation}
                />

                <DetailItem
                  icon={CalendarDays}
                  label="Internship Period"
                  value={`${formatDate(
                    application.tentativeStartDate,
                  )} – ${formatDate(application.tentativeEndDate)}`}
                />

                <DetailItem
                  icon={FileText}
                  label="Submitted On"
                  value={formatDate(certificate.submittedAt)}
                />
              </Card.Content>
            </Card>

            <Card>
              <Card.Header>
                <Card.Title>Internship Feedback</Card.Title>
              </Card.Header>

              <Card.Content>
                <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">
                  Student Rating
                </p>

                <div className="mt-2 flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((value) => (
                    <Star
                      key={value}
                      size={20}
                      className={
                        value <= Number(certificate.rating)
                          ? "fill-amber-400 text-amber-400"
                          : "text-gray-300"
                      }
                    />
                  ))}

                  <span className="ml-2 text-sm font-semibold">
                    {certificate.rating ?? "—"}/5
                  </span>
                </div>

                <p className="mt-5 text-xs font-medium uppercase tracking-wide text-ink-muted">
                  Experience
                </p>

                <p className="mt-2 whitespace-pre-wrap wrap-break-word text-sm leading-7 text-ink">
                  {certificate.experience || "No written experience provided."}
                </p>

                <p className="mt-5 text-xs font-medium uppercase tracking-wide text-ink-muted">
                  Skills Acquired
                </p>

                <div className="mt-2 flex flex-wrap gap-2">
                  {skills.length ? (
                    skills.map((skill, index) => (
                      <span
                        key={`${skill}-${index}`}
                        className="rounded-md bg-brand-100 px-2.5 py-1 text-xs font-medium text-brand-700"
                      >
                        {skill}
                      </span>
                    ))
                  ) : (
                    <p className="text-sm text-ink-muted">
                      No skills provided.
                    </p>
                  )}
                </div>
              </Card.Content>
            </Card>
          </div>

          <Card className="min-w-0">
            <Card.Header>
              <Card.Title>Certificate Preview</Card.Title>

              <Card.Description className="break-all">
                {certificate.experienceLetter?.fileName ||
                  "Experience Certificate.pdf"}
              </Card.Description>
            </Card.Header>

            <Card.Content>
              {loading ? (
                <div className="flex min-h-100 flex-col items-center justify-center gap-3 rounded-lg bg-cream-soft">
                  <LoaderCircle
                    size={30}
                    className="animate-spin text-brand-600"
                  />

                  <p className="text-sm text-ink-muted">
                    Loading certificate...
                  </p>
                </div>
              ) : error ? (
                <div className="flex min-h-100 flex-col items-center justify-center gap-3 rounded-lg bg-red-50 p-4 text-center">
                  <AlertCircle size={30} className="text-red-500" />

                  <p className="text-sm text-red-600">{error}</p>
                </div>
              ) : pdfUrl ? (
                <>
                  <div className="mb-3 flex justify-end">
                    <a
                      href={pdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline"
                    >
                      Open in new tab
                      <ExternalLink size={14} />
                    </a>
                  </div>

                  <iframe
                    src={pdfUrl}
                    title="Internship experience certificate PDF"
                    className="h-[65vh] min-h-100 w-full rounded-lg border border-border"
                  />
                </>
              ) : (
                <div className="flex min-h-100 items-center justify-center text-sm text-ink-muted">
                  Certificate preview unavailable
                </div>
              )}
            </Card.Content>
          </Card>

          {certificate.interviewCertificate?.fileName && (
            <Card className="min-w-0 lg:col-start-2">
              <Card.Header>
                <Card.Title>Interview Experience Certificate</Card.Title>
                <Card.Description className="break-all">
                  {certificate.interviewCertificate.fileName}
                </Card.Description>
              </Card.Header>
              <Card.Content>
                {interviewLoading ? (
                  <div className="flex min-h-72 items-center justify-center gap-3 rounded-lg bg-cream-soft">
                    <LoaderCircle size={26} className="animate-spin text-brand-600" />
                    <p className="text-sm text-ink-muted">Loading certificate...</p>
                  </div>
                ) : interviewError ? (
                  <div className="flex min-h-72 items-center justify-center gap-3 rounded-lg bg-red-50 p-4 text-center">
                    <AlertCircle size={24} className="text-red-500" />
                    <p className="text-sm text-red-600">{interviewError}</p>
                  </div>
                ) : interviewPdfUrl ? (
                  <>
                    <div className="mb-3 flex justify-end">
                      <a href={interviewPdfUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline">
                        Open in new tab <ExternalLink size={14} />
                      </a>
                    </div>
                    <iframe src={interviewPdfUrl} title="Interview experience certificate PDF" className="h-[55vh] min-h-72 w-full rounded-lg border border-border" />
                  </>
                ) : (
                  <div className="flex min-h-72 items-center justify-center text-sm text-ink-muted">Certificate preview unavailable</div>
                )}
              </Card.Content>
            </Card>
          )}
        </div>
      </div>
    </Modal>
  );
};

export default CertificateDetails;
