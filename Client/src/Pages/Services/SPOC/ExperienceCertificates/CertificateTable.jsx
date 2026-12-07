import { Eye, Download, Star, FileCheck2, LoaderCircle } from "lucide-react";
import { Table, Button } from "../../../../Components";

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

const CertificateTable = ({
  certificates = [],
  loading,
  onView,
  onDownload,
  downloadingId,
}) => {
  const columns = [
    {
      key: "student",
      header: "Student",
      render: (record) => (
        <div className="flex min-w-45 items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-100 text-sm font-bold text-brand-700">
            {record.student?.fullName?.trim().charAt(0).toUpperCase() || "S"}
          </div>

          <div className="min-w-0">
            <p className="font-semibold text-ink">
              {record.student?.fullName || "Unknown Student"}
            </p>

            <p className="mt-1 text-xs text-ink-muted">
              {record.student?.rollNumber || "—"}
            </p>
          </div>
        </div>
      ),
    },

    {
      key: "department",
      header: "Department",
      render: (record) => (
        <span className="inline-flex rounded-md bg-cream-dark px-2.5 py-1 text-xs font-medium text-ink">
          {record.student?.department || "—"}
        </span>
      ),
    },

    {
      key: "organisation",
      header: "Organisation",
      render: (record) => (
        <div className="min-w-40">
          <p className="font-medium text-ink">
            {record.organisation?.organisationName || "Unknown Organisation"}
          </p>

          <p className="mt-1 text-xs text-ink-muted">
            {record.application?.designation || "Intern"}
          </p>
        </div>
      ),
    },

    {
      key: "rating",
      header: "Rating",
      render: (record) => (
        <div className="flex items-center gap-1.5">
          <Star size={15} className="fill-amber-400 text-amber-400" />

          <span className="font-medium text-ink">{record.rating ?? "—"}/5</span>
        </div>
      ),
    },

    {
      key: "submittedAt",
      header: "Uploaded On",
      render: (record) => (
        <span className="whitespace-nowrap text-sm text-ink-muted">
          {formatDate(record.submittedAt)}
        </span>
      ),
    },

    {
      key: "certificate",
      header: "Certificate",
      render: () => (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
          <FileCheck2 size={14} />
          Uploaded
        </span>
      ),
    },

    {
      key: "actions",
      header: "Actions",
      align: "right",

      render: (record) => (
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={() => onView(record)}>
            <Eye size={15} />
            View
          </Button>

          <Button
            variant="outline"
            size="sm"
            aria-label={`Download certificate for ${record.student?.fullName || "student"}`}
            disabled={downloadingId === record._id}
            onClick={() => onDownload(record)}
          >
            {downloadingId === record._id ? (
              <LoaderCircle size={15} className="animate-spin" />
            ) : (
              <Download size={15} />
            )}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <Table
      columns={columns}
      data={certificates}
      loading={loading}
      getRowKey={(record) => record._id}
      emptyTitle="No experience certificates found"
      emptyDescription="Uploaded student certificates matching your filters will appear here."
    />
  );
};

export default CertificateTable;
