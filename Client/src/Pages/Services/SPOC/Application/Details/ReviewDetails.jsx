import {
  ClipboardCheck,
  UserRound,
  CalendarClock,
  MessageSquare,
} from "lucide-react";
import { DetailsCard, DetailItem } from "./DetailComponents";

const formatDate = (date) => {
  if (!date) return "Not yet reviewed";

  return new Date(date).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  });
};

export default function ReviewDetails({ review = {} }) {
  return (
    <DetailsCard
      icon={<ClipboardCheck size={20} />}
      title="Review Details"
      description="Review information recorded for this application."
    >
      <div className="grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">
        <DetailItem
          icon={<UserRound size={16} />}
          label="Reviewed by TPO"
          value={review.tpoName || "Not yet reviewed"}
        />

        <DetailItem
          icon={<CalendarClock size={16} />}
          label="TPO Review Date"
          value={formatDate(review.tpoReviewedAt)}
        />

        <DetailItem
          icon={<UserRound size={16} />}
          label="Reviewed by SPOC"
          value={review.spocName || "Not yet reviewed"}
        />

        <DetailItem
          icon={<CalendarClock size={16} />}
          label="SPOC Review Date"
          value={formatDate(review.spocReviewedAt)}
        />

        <DetailItem
          icon={<CalendarClock size={16} />}
          label="Last Updated"
          value={formatDate(review.updatedAt)}
        />

        <DetailItem
          icon={<MessageSquare size={16} />}
          label="Review Remarks"
          value={review.remarks || "No remarks"}
        />
      </div>
    </DetailsCard>
  );
}
