import { useState } from "react";
import { useSelector } from "react-redux";
import { motion } from "framer-motion";
import {
  BellRing,
  AlertCircle,
  RefreshCw,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { Button, Card } from "../../../../Components/index";
import { usePendingExperiences } from "../../../../Services/Queries/internshipExperience.quires";
import InternshipExperienceModal from "./InternshipExperienceModal";
import InternshipExperienceCard from "./InternshipExperienceCard";

const StudentExperiencePrompt = ({ studentId, onSuccess }) => {
  const [selectedApplication, setSelectedApplication] = useState(null);
  const [isExpanded, setIsExpanded] = useState(true);
  const { data, isLoading, isError, refetch, isFetching } =
    usePendingExperiences(studentId);
  const applications = data?.data || [];
  const activeApplication = applications.find(
    (application) => application._id === selectedApplication,
  );

  const handleOpenModal = (application) => {
    setSelectedApplication(application._id);
  };

  const handleCloseModal = () => {
    setSelectedApplication(null);
  };

  const handleSuccess = () => {
    setSelectedApplication(null);
    onSuccess?.();
  };

  if (isLoading) {
    return null;
  }

  if (isError && !applications.length) {
    return (
      <Card className="border-red-200 bg-red-50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AlertCircle size={20} className="shrink-0 text-red-600" />

            <div>
              <p className="text-sm font-semibold text-red-800">
                Unable to check internship experiences
              </p>

              <p className="mt-1 text-xs text-red-600">
                Please try again to check your pending internship submissions.
              </p>
            </div>
          </div>

          <Button
            variant="outline"
            size="sm"
            disabled={isFetching}
            onClick={() => refetch()}
          >
            <RefreshCw size={14} className={isFetching ? "animate-spin" : ""} />
            Try Again
          </Button>
        </div>
      </Card>
    );
  }

  if (!applications.length) {
    return null;
  }

  return (
    <>
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="overflow-hidden rounded-xl border border-amber-200 bg-amber-50/70 shadow-sm"
        aria-label="Pending internship experiences"
      >
        <div className="p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                <BellRing size={22} strokeWidth={1.8} />

                <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-amber-50 bg-amber-600 px-1 text-[10px] font-bold text-white">
                  {applications.length}
                </span>
              </div>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-semibold text-amber-950 sm:text-base">
                    Internship Experience Required
                  </h2>

                  <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                    Action Required
                  </span>
                </div>

                <p className="mt-1.5 max-w-3xl text-xs leading-5 text-amber-800 sm:text-sm sm:leading-6">
                  {applications.length === 1
                    ? "Your scheduled internship period has ended."
                    : `You have ${applications.length} internships whose scheduled periods have ended.`}{" "}
                  Please share your internship experience and upload both
                  required certificates to complete your institutional records.
                </p>
              </div>
            </div>

            <button
              type="button"
              aria-label={
                isExpanded
                  ? "Collapse pending experiences"
                  : "Expand pending experiences"
              }
              aria-expanded={isExpanded}
              aria-controls="pending-internship-experiences"
              onClick={() => setIsExpanded((previous) => !previous)}
              className="focus-ring flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-amber-700 transition-colors hover:bg-amber-100 hover:cursor-pointer"
            >
              {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
            </button>
          </div>

          {isExpanded && (
            <div id="pending-internship-experiences" className="mt-5 space-y-3">
              {applications.map((application) => (
                <InternshipExperienceCard
                  key={application._id}
                  application={application}
                  onSubmit={handleOpenModal}
                />
              ))}
            </div>
          )}

          {!isExpanded && (
            <div className="mt-3 pl-14">
              <button
                type="button"
                onClick={() => setIsExpanded(true)}
                className="text-xs font-semibold text-amber-800 underline-offset-4 hover:underline hover:cursor-pointer"
              >
                View {applications.length} pending{" "}
                {applications.length === 1 ? "submission" : "submissions"}
              </button>
            </div>
          )}
        </div>
      </motion.section>

      {activeApplication && (
        <InternshipExperienceModal
          key={activeApplication._id}
          application={activeApplication}
          studentId={studentId}
          onClose={handleCloseModal}
          onSuccess={handleSuccess}
        />
      )}
    </>
  );
};

const InternshipExperiencePrompt = ({ onSuccess }) => {
  const user = useSelector((state) => state.auth?.user);

  if (!user?._id || user.role !== "student") {
    return null;
  }

  return (
    <StudentExperiencePrompt
      key={user._id}
      studentId={user._id}
      onSuccess={onSuccess}
    />
  );
};

export default InternshipExperiencePrompt;
