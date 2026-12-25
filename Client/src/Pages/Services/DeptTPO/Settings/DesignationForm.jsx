import { useState } from "react";
import { GraduationCap, Loader2, Save } from "lucide-react";
import { Select } from "../../../../Components";

const POSITION_OPTIONS = [
  {
    label: "Assistant Professor",
    value: "assistant_professor",
  },
  {
    label: "Associate Professor",
    value: "associate_professor",
  },
  {
    label: "Professor",
    value: "professor",
  },
];

const DesignationForm = ({ profile, onSubmit, isSaving = false }) => {
  const currentPosition = profile?.position ?? "";

  const [position, setPosition] = useState(
    POSITION_OPTIONS.some((option) => option.value === currentPosition)
      ? currentPosition
      : "",
  );

  const [error, setError] = useState("");

  const isDirty = position !== currentPosition;

  const currentPositionLabel = POSITION_OPTIONS.find(
    (option) => option.value === currentPosition,
  )?.label;

  const handleChange = (event) => {
    setPosition(event.target.value);
    setError("");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (isSaving) return;

    if (!position) {
      setError("Please select your academic designation");
      return;
    }

    if (!POSITION_OPTIONS.some((option) => option.value === position)) {
      setError("Please select a valid academic designation");
      return;
    }

    if (!isDirty) return;

    await onSubmit(position);
  };

  const handleReset = () => {
    setPosition(currentPositionLabel ? currentPosition : "");
    setError("");
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      {/* Current designation */}
      <div className="flex items-center gap-3 rounded-xl border border-border bg-cream-soft p-4">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-700/10 text-brand-700">
          <GraduationCap className="size-5" strokeWidth={1.8} />
        </span>

        <div className="min-w-0">
          <p className="text-xs font-medium text-ink-muted">
            Current designation
          </p>

          <p className="mt-0.5 text-sm font-semibold text-ink">
            {currentPositionLabel || "Not configured"}
          </p>
        </div>
      </div>

      {/* Designation selection */}
      <div className="w-full sm:max-w-md">
        <Select
          id="position"
          name="position"
          label="Academic designation"
          aria-label="Academic designation"
          placeholder="Select your academic designation"
          options={POSITION_OPTIONS}
          value={position}
          onChange={handleChange}
          disabled={isSaving}
          error={error}
          aria-invalid={Boolean(error)}
          required
        />

        <p className="mt-2 text-xs leading-relaxed text-ink-muted">
          Select your current academic designation as per official college
          records.
        </p>
      </div>

      {/* Form actions */}
      <div className="flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:justify-end">
        {isDirty && position && (
          <button
            type="button"
            onClick={handleReset}
            disabled={isSaving}
            className="
              inline-flex h-11 items-center justify-center
              rounded-lg border border-border
              px-5 text-sm font-medium text-ink
              transition-colors hover:bg-cream-soft
              disabled:cursor-not-allowed disabled:opacity-60
            "
          >
            Cancel
          </button>
        )}

        <button
          type="submit"
          disabled={isSaving || !isDirty || !position}
          className="
            inline-flex h-11 items-center justify-center
            gap-2 rounded-lg bg-brand-700
            px-5 text-sm font-medium text-white
            shadow-sm transition-all
            hover:bg-brand-800
            focus-visible:outline-none
            focus-visible:ring-2
            focus-visible:ring-brand-600/30
            disabled:cursor-not-allowed
            disabled:opacity-50
          "
        >
          {isSaving ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              Saving...
            </>
          ) : (
            <>
              <Save className="size-4" />
              Save designation
            </>
          )}
        </button>
      </div>
    </form>
  );
};

export default DesignationForm;
