import {
  Building2,
  CalendarDays,
  BriefcaseBusiness,
  ArrowRight,
  FileUp,
} from "lucide-react";
import { Button } from "../../../../Components/index";

const formatDate = (value) => {
  if (!value) return "Not specified";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Not specified";
  }
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(date);
};

const InternshipExperienceCard = ({ application, onSubmit }) => {
  return (
    <div className="rounded-xl border border-border bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Building2 size={22} strokeWidth={1.8} />
          </div>

          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-foreground sm:text-base">
              {application.organisation?.organisationName ||
                "Internship Organisation"}
            </h3>

            <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground sm:text-sm">
              <BriefcaseBusiness size={14} className="shrink-0" />

              <span>{application.designation}</span>
            </div>
          </div>
        </div>

        <span className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          Internship ended
        </span>
      </div>

      <div className="mt-4 grid gap-3 rounded-lg bg-muted/40 p-3 sm:grid-cols-2">
        <div className="flex items-start gap-2">
          <CalendarDays
            size={16}
            className="mt-0.5 shrink-0 text-muted-foreground"
          />

          <div>
            <p className="text-xs text-muted-foreground">
              Internship start date
            </p>

            <p className="mt-0.5 text-sm font-medium text-foreground">
              {formatDate(application.tentativeStartDate)}
            </p>
          </div>
        </div>

        <div className="flex items-start gap-2">
          <CalendarDays
            size={16}
            className="mt-0.5 shrink-0 text-muted-foreground"
          />

          <div>
            <p className="text-xs text-muted-foreground">Internship end date</p>

            <p className="mt-0.5 text-sm font-medium text-foreground">
              {formatDate(application.tentativeEndDate)}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <FileUp size={16} className="shrink-0" />

          <span>Experience report and two PDF certificates required</span>
        </div>

        <Button
          size="sm"
          onClick={() => onSubmit(application)}
          className="shrink-0 bg-primary text-white hover:bg-primary/90"
        >
          Submit Experience
          <ArrowRight size={15} strokeWidth={2} />
        </Button>
      </div>
    </div>
  );
};

export default InternshipExperienceCard;
