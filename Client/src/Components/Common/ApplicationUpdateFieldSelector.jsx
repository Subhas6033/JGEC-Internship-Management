const OPTIONS = [
  ["tentativeStartDate", "Start date"],
  ["tentativeEndDate", "End date"],
  ["tentativeWorkLocations", "Work locations"],
  ["organisationsEmployye", "Apply to (contact person)"],
  ["designation", "Internship role"],
  ["modeOfInternship", "Mode of internship"],
  ["internshipType", "Internship type"],
];

export default function ApplicationUpdateFieldSelector({
  value = [],
  onChange,
}) {
  const toggle = (field) => {
    const next = value.includes(field)
      ? value.filter((item) => item !== field)
      : [...value, field];
    onChange(next);
  };

  return (
    <fieldset className="rounded-xl border border-border bg-cream-soft p-4">
      <legend className="px-1 text-sm font-semibold text-ink">
        Fields the student must update <span className="text-red-600">*</span>
      </legend>
      <p className="mb-3 text-xs leading-5 text-ink-muted">
        Only selected fields will be editable during resubmission.
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        {OPTIONS.map(([field, label]) => (
          <label
            key={field}
            className="flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-white px-3 py-2 text-sm text-ink hover:border-brand-600/50"
          >
            <input
              type="checkbox"
              checked={value.includes(field)}
              onChange={() => toggle(field)}
              className="size-4 accent-brand-700"
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
