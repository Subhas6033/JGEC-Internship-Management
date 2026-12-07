import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  Award,
  AlertCircle,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Card, Button } from "../../../../Components";
import {
  fadeUp,
  staggerContainer,
  viewport,
} from "../../../../Animations/animations";
import {
  useSpocExperienceCertificates,
  useSpocExperienceCertificatePdf,
} from "../../../../Services/Queries/spocExperience.quires";
import CertificateStats from "./CertificateStats";
import CertificateFilters from "./CertificateFilters";
import CertificateTable from "./CertificateTable";
import CertificateDetails from "./CertificateDetails";

const PAGE_SIZE = 10;

const SPOCExperienceCertificates = () => {
  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState("all");
  const [rating, setRating] = useState("all");
  const [page, setPage] = useState(1);
  const [selectedCertificate, setSelectedCertificate] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);
  const [actionError, setActionError] = useState("");
  const { data, isLoading, isFetching, isError, error, refetch } =
    useSpocExperienceCertificates();
  const downloadMutation = useSpocExperienceCertificatePdf();
  const certificates = useMemo(() => (Array.isArray(data) ? data : []), [data]);

  const departments = useMemo(
    () =>
      [
        ...new Set(
          certificates
            .map((record) => record.student?.department)
            .filter(Boolean),
        ),
      ].sort(),
    [certificates],
  );

  const filteredCertificates = useMemo(() => {
    const query = search.trim().toLowerCase();

    return certificates.filter((record) => {
      const student = record.student || {};
      const organisation = record.organisation || {};
      const application = record.application || {};

      if (department !== "all" && student.department !== department) {
        return false;
      }

      if (rating !== "all" && Number(record.rating) !== Number(rating)) {
        return false;
      }

      if (!query) return true;

      const searchableText = [
        student.fullName,
        student.rollNumber,
        student.email,
        student.department,
        organisation.organisationName,
        organisation.organisationLocation,
        application.designation,
        record.experience,
        record.experienceLetter?.fileName,
        ...(Array.isArray(record.skills) ? record.skills : [record.skills]),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return searchableText.includes(query);
    });
  }, [certificates, search, department, rating]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredCertificates.length / PAGE_SIZE),
  );

  const currentPage = Math.min(page, totalPages);

  const paginatedCertificates = useMemo(
    () =>
      filteredCertificates.slice(
        (currentPage - 1) * PAGE_SIZE,
        currentPage * PAGE_SIZE,
      ),
    [filteredCertificates, currentPage],
  );

  const handleSearchChange = (value) => {
    setSearch(value);
    setPage(1);
  };

  const handleDepartmentChange = (value) => {
    setDepartment(value);
    setPage(1);
  };

  const handleRatingChange = (value) => {
    setRating(value);
    setPage(1);
  };

  const handleReset = () => {
    setSearch("");
    setDepartment("all");
    setRating("all");
    setPage(1);
  };

  const handleDownload = async (certificate) => {
    if (!certificate?._id || downloadingId) {
      return;
    }

    setDownloadingId(certificate._id);
    setActionError("");

    try {
      const blob = await downloadMutation.mutateAsync({
        certificateId: certificate._id,
        download: true,
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download =
        certificate.experienceLetter?.fileName ||
        `Experience-Certificate-${certificate._id}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setActionError(error.message || "Unable to download certificate");
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <motion.div
      initial="hidden"
      animate="visible"
      variants={staggerContainer}
      className="box-border w-full min-w-0 max-w-none overflow-x-hidden px-4 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-8"
    >
      <motion.section variants={fadeUp} viewport={viewport}>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-brand-100 text-brand-700">
              <Award size={25} />
            </div>

            <div>
              <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
                Experience Certificates
              </h1>

              <p className="mt-2 max-w-2xl text-sm leading-6 text-ink-muted">
                View internship completion certificates, student experiences and
                skills submitted after successful internship completion.
              </p>
            </div>
          </div>

          <Button
            variant="outline"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            <RefreshCw size={16} className={isFetching ? "animate-spin" : ""} />
            Refresh
          </Button>
        </div>
      </motion.section>

      <motion.section variants={fadeUp} className="mt-6">
        <CertificateStats certificates={certificates} loading={isLoading} />
      </motion.section>

      {isError ? (
        <motion.section variants={fadeUp} className="mt-6">
          <Card className="border-red-200 bg-red-50">
            <Card.Content className="p-6!">
              <div className="flex items-start gap-3">
                <AlertCircle size={22} className="shrink-0 text-red-600" />

                <div>
                  <h3 className="font-semibold text-red-700">
                    Unable to load certificates
                  </h3>

                  <p className="mt-1 text-sm text-red-600">
                    {error?.message || "Something went wrong"}
                  </p>

                  <Button
                    variant="outline"
                    className="mt-4"
                    onClick={() => refetch()}
                  >
                    Try Again
                  </Button>
                </div>
              </div>
            </Card.Content>
          </Card>
        </motion.section>
      ) : (
        <>
          <motion.section variants={fadeUp} className="mt-6">
            <CertificateFilters
              search={search}
              onSearchChange={handleSearchChange}
              department={department}
              onDepartmentChange={handleDepartmentChange}
              departments={departments}
              rating={rating}
              onRatingChange={handleRatingChange}
              onReset={handleReset}
              onRefresh={refetch}
              refreshing={isFetching}
            />
          </motion.section>

          {actionError && (
            <div
              role="alert"
              className="mt-4 flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-3"
            >
              <AlertCircle size={18} className="text-red-600" />

              <p className="flex-1 text-sm text-red-700">{actionError}</p>

              <Button
                variant="ghost"
                size="sm"
                onClick={() => setActionError("")}
              >
                Dismiss
              </Button>
            </div>
          )}

          <motion.section variants={fadeUp} className="mt-7">
            <div className="mb-4">
              <h2 className="text-lg font-bold text-ink sm:text-xl">
                Uploaded Certificates
              </h2>

              <p className="mt-1 text-sm text-ink-muted">
                {filteredCertificates.length} certificate
                {filteredCertificates.length !== 1 ? "s" : ""} found
              </p>
            </div>

            <CertificateTable
              certificates={paginatedCertificates}
              loading={isLoading}
              onView={setSelectedCertificate}
              onDownload={handleDownload}
              downloadingId={downloadingId}
            />

            {!isLoading && filteredCertificates.length > 0 && (
              <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-ink-muted sm:text-sm">
                  Showing {(currentPage - 1) * PAGE_SIZE + 1}
                  {" – "}
                  {Math.min(
                    currentPage * PAGE_SIZE,
                    filteredCertificates.length,
                  )}{" "}
                  of {filteredCertificates.length}
                </p>

                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={currentPage <= 1}
                    onClick={() => setPage(currentPage - 1)}
                  >
                    <ChevronLeft size={16} />
                    Previous
                  </Button>

                  <span className="px-2 text-sm font-medium text-ink">
                    {currentPage} / {totalPages}
                  </span>

                  <Button
                    variant="outline"
                    size="sm"
                    disabled={currentPage >= totalPages}
                    onClick={() => setPage(currentPage + 1)}
                  >
                    Next
                    <ChevronRight size={16} />
                  </Button>
                </div>
              </div>
            )}
          </motion.section>
        </>
      )}

      <CertificateDetails
        certificate={selectedCertificate}
        open={Boolean(selectedCertificate)}
        onClose={() => setSelectedCertificate(null)}
        onDownload={handleDownload}
        downloading={Boolean(
          selectedCertificate && downloadingId === selectedCertificate._id,
        )}
      />
    </motion.div>
  );
};

export default SPOCExperienceCertificates;
