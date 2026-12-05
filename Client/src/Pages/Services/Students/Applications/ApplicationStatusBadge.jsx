import {
  CheckCircle2,
  Clock3,
  CircleDashed,
  XCircle,
  FileCheck2,
  FileText,
  AlertCircle,
  ShieldCheck,
  Hourglass,
  Ban,
} from "lucide-react";

const statusConfig = {
  // Neutral
  draft: {
    label: "Draft",
    icon: FileText,
    className: "border-gray-200 bg-gray-100 text-gray-700",
  },
  withdrawn: {
    label: "Withdrawn",
    icon: Ban,
    className: "border-slate-200 bg-slate-100 text-slate-600",
  },
  // In progress
  submitted: {
    label: "Submitted",
    icon: CircleDashed,
    className: "border-ink/10 bg-cream-dark text-ink",
  },
  under_tpo_review: {
    label: "Under TPO Review",
    icon: Clock3,
    className: "border-info/30 bg-info/10 text-info",
  },
  under_spoc_review: {
    label: "Under SPOC Review",
    icon: Clock3,
    className: "border-violet-200 bg-violet-50 text-violet-700",
  },
  // Needs attention
  update_required: {
    label: "Update Required",
    icon: AlertCircle,
    className: "border-amber-300 bg-amber-100 text-amber-800",
  },
  pending_admin_approval: {
    label: "Pending Admin Approval",
    icon: Hourglass,
    className: "border-orange-300 bg-orange-100 text-orange-800",
  },
  // Approved (intermediate)
  approved_by_tpo: {
    label: "Approved by TPO",
    icon: CheckCircle2,
    className: "border-brand-200 bg-brand-50 text-brand-700",
  },
  approved_by_spoc: {
    label: "Approved by SPOC",
    icon: ShieldCheck,
    className: "border-brand-300 bg-brand-100 text-brand-800",
  },
  // Final
  noc_generated: {
    label: "NOC Generated",
    icon: FileCheck2,
    className: "border-emerald-300 bg-emerald-100 text-emerald-800",
  },
  // Rejected
  rejected: {
    label: "Rejected",
    icon: XCircle,
    className: "border-danger/30 bg-danger/10 text-danger",
  },
};

const ApplicationStatusBadge = ({ status }) => {
  const config = statusConfig[status] ?? statusConfig.submitted;
  const Icon = config.icon;

  return (
    <span
      className={`
        inline-flex
        items-center
        gap-1.5
        rounded-full
        px-2.5
        py-1
        text-[11px]
        font-semibold
        ${config.className}
      `}
    >
      <Icon size={13} strokeWidth={1.9} />
      {config.label}
    </span>
  );
};

export default ApplicationStatusBadge;
