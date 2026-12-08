import { Router } from "express";
import {
  listSpocNotifications,
  markAllSpocNotificationsRead,
  markSpocNotificationRead,
} from "../services/spoc/notification.controller.js";
import { authenticateUser } from "../middlewares/auth.middleware.js";
import { requireRole } from "../middlewares/role.middleware.js";

const spocNotificationRoutes = Router();

spocNotificationRoutes.use(authenticateUser, requireRole("spoc"));
spocNotificationRoutes
  .get("/notifications", listSpocNotifications)
  .patch("/notifications/read-all", markAllSpocNotificationsRead)
  .patch("/notifications/:notificationId/read", markSpocNotificationRead);

export { spocNotificationRoutes };
