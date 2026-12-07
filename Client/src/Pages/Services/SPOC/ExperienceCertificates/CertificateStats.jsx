import { Award, Building2, GraduationCap, Star } from "lucide-react";
import { Card } from "../../../../Components";

const CertificateStats = ({ certificates = [], loading = false }) => {
  const organisations = new Set(
    certificates
      .map(
        (record) =>
          record.organisation?._id || record.organisation?.organisationName,
      )
      .filter(Boolean),
  ).size;

  const departments = new Set(
    certificates.map((record) => record.student?.department).filter(Boolean),
  ).size;

  const ratings = certificates
    .map((record) => Number(record.rating))
    .filter((rating) => Number.isFinite(rating) && rating >= 1 && rating <= 5);

  const averageRating = ratings.length
    ? (
        ratings.reduce((total, rating) => total + rating, 0) / ratings.length
      ).toFixed(1)
    : "—";

  const stats = [
    {
      label: "Total Certificates",
      value: certificates.length,
      icon: Award,
      description: "Uploaded completion certificates",
      color: "bg-brand-100 text-brand-700",
    },
    {
      label: "Organisations",
      value: organisations,
      icon: Building2,
      description: "Internship organisations",
      color: "bg-blue-50 text-blue-600",
    },
    {
      label: "Departments",
      value: departments,
      icon: GraduationCap,
      description: "Departments represented",
      color: "bg-violet-50 text-violet-600",
    },
    {
      label: "Average Rating",
      value: averageRating,
      icon: Star,
      description: "Student internship feedback",
      color: "bg-amber-50 text-amber-600",
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {stats.map(({ label, value, icon: Icon, description, color }) => (
        <Card key={label}>
          <Card.Content className="p-5!">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-medium text-ink-muted">{label}</p>

              <div
                className={`flex size-10 items-center justify-center rounded-xl ${color}`}
              >
                <Icon size={20} />
              </div>
            </div>

            {loading ? (
              <div className="mt-3 h-8 w-20 animate-pulse rounded-md bg-cream-dark" />
            ) : (
              <h3 className="mt-3 text-3xl font-bold text-ink">{value}</h3>
            )}

            <p className="mt-2 text-xs text-ink-muted">{description}</p>
          </Card.Content>
        </Card>
      ))}
    </div>
  );
};

export default CertificateStats;
