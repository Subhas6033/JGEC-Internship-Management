import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient as api } from "../api/apiClient";

const BASE = "/spoc/notifications";
const KEY = ["spoc-notifications"];

const fetchNotifications = async () => {
  const { data } = await api.get(BASE);
  const list = data?.data ?? data;
  return Array.isArray(list) ? list : [];
};

export const useSpocNotifications = () =>
  useQuery({
    queryKey: KEY,
    queryFn: fetchNotifications,
    refetchInterval: 30_000,
  });

const useReadMutation = (request, applyRead) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: request,
    onMutate: async (arg) => {
      await queryClient.cancelQueries({ queryKey: KEY });
      const previous = queryClient.getQueryData(KEY);
      queryClient.setQueryData(KEY, (current = []) =>
        current.map((notification) => applyRead(notification, arg)),
      );
      return { previous };
    },
    onError: (_error, _arg, context) => {
      if (context?.previous) queryClient.setQueryData(KEY, context.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
};

export const useMarkSpocNotificationRead = () =>
  useReadMutation(
    (notificationId) => api.patch(`${BASE}/${notificationId}/read`),
    (notification, notificationId) =>
      String(notification._id) === String(notificationId)
        ? { ...notification, status: "read" }
        : notification,
  );

export const useMarkAllSpocNotificationsRead = () =>
  useReadMutation(
    () => api.patch(`${BASE}/read-all`),
    (notification) => ({ ...notification, status: "read" }),
  );
