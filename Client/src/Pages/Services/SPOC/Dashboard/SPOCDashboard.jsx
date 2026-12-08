import { motion } from "framer-motion";
import DashboardHeader from "./DashboardHeader";
import StatsOverview from "./StatsOverview";
import ApplicationStatusChart from "./ApplicationStatusChart";
import MonthlyApplicationsChart from "./MonthlyApplicationsChart";
import PlacementProgress from "./PlacementProgress";
import RecentApplications from "./RecentApplications";
import PendingTasks from "./PendingTasks";
import QuickActions from "./QuickActions";
import { useSpocDashboard } from "../../../../Services/Queries/spocDashboard.queries";
import { Card } from "../../../../Components/index";
import {
  fadeUp,
  pageFade,
  viewport,
} from "../../../../Animations/animations";

const SPOCDashboard = ({ onNavigate }) => {
  const { data: dashboardData, isLoading, isError, error } = useSpocDashboard();

  if (isLoading) {
    return (
      <motion.div
        initial="hidden"
        animate="visible"
        variants={pageFade}
        className="min-h-screen space-y-8 bg-cream-soft p-4 sm:p-6 lg:p-8"
      >
        <div className="flex min-h-96 items-center justify-center">
          <p className="text-sm text-ink-muted">Loading dashboard...</p>
        </div>
      </motion.div>
    );
  }

  if (isError) {
    return (
      <motion.div
        initial="hidden"
        animate="visible"
        variants={pageFade}
        className="min-h-screen space-y-8 bg-cream-soft p-4 sm:p-6 lg:p-8"
      >
        <div className="px-4 py-8">
          <Card className="border-red-200 bg-red-50">
            <Card.Content className="p-6">
              <p className="text-sm font-semibold text-red-700">
                Failed to load dashboard
              </p>
              <p className="mt-1 text-xs text-red-600">
                {error?.response?.data?.message ||
                  error?.message ||
                  "Something went wrong"}
              </p>
            </Card.Content>
          </Card>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div className="min-h-screen space-y-8 bg-cream-soft p-4 sm:p-6 lg:p-8">
      {/* Dashboard Header */}
      <motion.section initial="hidden" whileInView="visible" viewport={viewport} variants={fadeUp}>
        <DashboardHeader onNavigate={onNavigate} />
      </motion.section>

      {/* Overview Statistics */}
      <motion.section initial="hidden" whileInView="visible" viewport={viewport} variants={fadeUp}>
        <StatsOverview data={dashboardData} />
      </motion.section>

      {/* Application and Placement Analytics */}
      <motion.section initial="hidden" whileInView="visible" viewport={viewport} variants={fadeUp}>
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-ink">
            Placement Analytics
          </h2>
          <p className="text-sm text-muted-foreground">
            Application trends and placement performance
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <ApplicationStatusChart data={dashboardData?.applicationStatus} />
          <MonthlyApplicationsChart data={dashboardData?.monthlyApplications} />
        </div>
      </motion.section>

      {/* Placement Progress */}
      <motion.section initial="hidden" whileInView="visible" viewport={viewport} variants={fadeUp}>
        <PlacementProgress data={dashboardData?.placementStats} />
      </motion.section>

      {/* Recent Applications */}
      <motion.section initial="hidden" whileInView="visible" viewport={viewport} variants={fadeUp}>
        <RecentApplications
          data={dashboardData?.recentApplications}
          onViewAll={() => onNavigate?.("applications")}
        />
      </motion.section>

      {/* Tasks and Deadlines */}
      <motion.section
        initial="hidden"
        whileInView="visible"
        viewport={viewport}
        variants={fadeUp}
        className="grid grid-cols-1 gap-5 xl:grid-cols-2"
      >
        <PendingTasks
          data={dashboardData?.pendingTasks}
          onViewAll={() => onNavigate?.("applications")}
        />
      </motion.section>

      {/* Quick Actions */}
      <motion.section initial="hidden" whileInView="visible" viewport={viewport} variants={fadeUp}>
        <QuickActions onNavigate={onNavigate} />
      </motion.section>
    </motion.div>
  );
};

export default SPOCDashboard;
