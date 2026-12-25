import { GraduationCap } from "lucide-react";
import { Card } from "../../../../Components";
import DesignationForm from "../../DeptTPO/Settings/DesignationForm";
import { useUpdateSpocDesignation } from "../../../../Services/Queries/spocProfile.quires";
import { SectionHeader } from "../Profile/SectionHeader";

const DesignationSettings = ({ spoc, onNotify }) => {
  const { mutateAsync: updateDesignation, isPending: isSavingDesignation } =
    useUpdateSpocDesignation();

  const handleSaveDesignation = async (position) => {
    try {
      await updateDesignation(position);

      onNotify(
        "success",
        "Designation updated",
        "Your academic designation has been updated successfully.",
      );

      return true;
    } catch (error) {
      onNotify(
        "error",
        "Designation update failed",
        error?.response?.data?.message ||
          error?.message ||
          "Could not update your academic designation. Please try again.",
      );

      return false;
    }
  };

  return (
    <Card className="w-full min-w-0 border-border bg-surface shadow-(--shadow-card)">
      <Card.Content className="p-4 sm:p-5 lg:p-6">
        <SectionHeader
          icon={GraduationCap}
          title="Academic designation"
          description="Manage your academic designation for official records and NOC documents."
        />

        <div className="mt-5">
          {spoc ? (
            <DesignationForm
              key={`${spoc._id}-${spoc.position ?? ""}`}
              profile={spoc}
              onSubmit={handleSaveDesignation}
              isSaving={isSavingDesignation}
            />
          ) : (
            <div className="animate-pulse space-y-4">
              <div className="h-20 w-full rounded-xl bg-cream-soft" />
              <div className="h-4 w-40 rounded bg-cream-soft" />
              <div className="h-12 w-full rounded-lg bg-cream-soft" />
              <div className="flex justify-end">
                <div className="h-11 w-40 rounded-lg bg-cream-soft" />
              </div>
            </div>
          )}
        </div>
      </Card.Content>
    </Card>
  );
};

export default DesignationSettings;
