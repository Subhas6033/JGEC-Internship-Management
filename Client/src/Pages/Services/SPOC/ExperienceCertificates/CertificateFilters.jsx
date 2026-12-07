import { Search, RotateCcw, RefreshCw } from "lucide-react";
import { Card, Input, Select, Button } from "../../../../Components";

const CertificateFilters = ({
  search,
  onSearchChange,
  department,
  onDepartmentChange,
  departments,
  rating,
  onRatingChange,
  onReset,
  onRefresh,
  refreshing = false,
}) => {
  const departmentOptions = [
    {
      label: "All Departments",
      value: "all",
    },
    ...departments.map((item) => ({
      label: item,
      value: item,
    })),
  ];

  const ratingOptions = [
    {
      label: "All Ratings",
      value: "all",
    },
    ...[5, 4, 3, 2, 1].map((value) => ({
      label: `${value} Star${value > 1 ? "s" : ""}`,
      value: String(value),
    })),
  ];

  return (
    <Card>
      <Card.Content className="p-4! sm:p-5!">
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-[1fr_180px_160px_auto]">
          <Input
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search name, roll number or organisation..."
            aria-label="Search certificates"
            startIcon={<Search size={18} />}
            animate={false}
          />

          <Select
            value={department}
            onChange={(event) => onDepartmentChange(event.target.value)}
            aria-label="Filter by department"
            options={departmentOptions}
          />

          <Select
            value={rating}
            onChange={(event) => onRatingChange(event.target.value)}
            aria-label="Filter by rating"
            options={ratingOptions}
          />

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="lg"
              onClick={onReset}
              className="flex-1"
            >
              <RotateCcw size={16} />
              Reset
            </Button>

            <Button
              variant="outline"
              size="lg"
              onClick={onRefresh}
              disabled={refreshing}
              aria-label="Refresh certificates"
              className="px-4!"
            >
              <RefreshCw
                size={17}
                className={refreshing ? "animate-spin" : ""}
              />
            </Button>
          </div>
        </div>
      </Card.Content>
    </Card>
  );
};

export default CertificateFilters;
