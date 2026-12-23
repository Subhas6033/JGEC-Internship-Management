import {
  CheckCircle2,
  FileText,
  RotateCcw,
  XCircle,
  LoaderCircle,
} from "lucide-react";
import { Button, Card } from "../../../../../Components/index";

export default function ApplicationActions({
  canReview,
  hasGeneratedNoc,
  actionLoading,
  onApprove,
  onSendBack,
  onReject,
  onOpenNoc,
}) {
  return (
    <Card className="border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-base font-bold text-slate-900">Review Actions</h2>

      <p className="mt-1 text-sm leading-6 text-slate-500">
        Choose the appropriate action for this application.
      </p>

      <div className="mt-5 flex flex-col gap-3">
        {canReview && (
          <>
            <Button
              block
              disabled={actionLoading}
              onClick={onApprove}
              className="w-full! border! border-emerald-700! bg-emerald-700! text-white! shadow-none! transition-colors hover:border-emerald-800! hover:bg-emerald-800! disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span className="inline-flex items-center justify-center gap-2">
                {actionLoading ? (
                  <LoaderCircle size={16} className="animate-spin" />
                ) : (
                  <CheckCircle2 size={16} />
                )}
                Forwarded for Approval
              </span>
            </Button>

            <Button
              block
              disabled={actionLoading}
              onClick={onSendBack}
              className="w-full! border! border-amber-300! bg-amber-50! text-amber-800! shadow-none! transition-colors hover:border-amber-400! hover:bg-amber-100! disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span className="inline-flex items-center justify-center gap-2">
                <RotateCcw size={16} />
                Send Back for Updates
              </span>
            </Button>

            <Button
              block
              disabled={actionLoading}
              onClick={onReject}
              className="w-full! border! border-red-200! bg-red-50! text-red-700! shadow-none! transition-colors hover:border-red-300! hover:bg-red-100! disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span className="inline-flex items-center justify-center gap-2">
                <XCircle size={16} />
                Reject Application
              </span>
            </Button>
          </>
        )}

        {hasGeneratedNoc && (
          <Button
            block
            disabled={actionLoading}
            onClick={onOpenNoc}
            className="w-full! border! border-emerald-700! bg-emerald-700! text-white! shadow-none! transition-colors hover:border-emerald-800! hover:bg-emerald-800! disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span className="inline-flex items-center justify-center gap-2">
              {actionLoading ? (
                <LoaderCircle size={16} className="animate-spin" />
              ) : (
                <FileText size={16} />
              )}
              {actionLoading ? "Opening NOC..." : "View NOC PDF"}
            </span>
          </Button>
        )}

        {!canReview && !hasGeneratedNoc && (
          <p className="rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-600">
            Review actions are unavailable for the current application status.
          </p>
        )}
      </div>
    </Card>
  );
}
