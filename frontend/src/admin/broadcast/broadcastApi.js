import authenticatedApi from "../../auth/authenticatedApi";
import { API_URL } from "../../apiConfig";

const base = `${API_URL}/broadcasts`;

export const fetchBroadcastDashboard = () => authenticatedApi.get(`${base}/dashboard/`);
export const fetchBroadcastLookups = () => authenticatedApi.get(`${base}/lookups/`);
export const fetchBroadcasts = (params = {}) => authenticatedApi.get(`${base}/`, { params });
export const fetchBroadcast = (id) => authenticatedApi.get(`${base}/${id}/`);
export const createBroadcast = (payload) => authenticatedApi.post(`${base}/`, payload);
export const updateBroadcast = (id, payload) => authenticatedApi.patch(`${base}/${id}/`, payload);
export const deleteBroadcast = (id) => authenticatedApi.delete(`${base}/${id}/`);
export const uploadBroadcastImage = (id, file) => {
  const form = new FormData();
  form.append("image", file);
  return authenticatedApi.post(`${base}/${id}/image/`, form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
};
export const previewBroadcast = (id) => authenticatedApi.post(`${base}/${id}/preview/`);
export const sendBroadcast = (id) => authenticatedApi.post(`${base}/${id}/send/`);
export const scheduleBroadcast = (id, scheduledAt) =>
  authenticatedApi.post(`${base}/${id}/schedule/`, { scheduled_at: scheduledAt });
export const cancelBroadcast = (id) => authenticatedApi.post(`${base}/${id}/cancel/`);
export const fetchBroadcastReport = (id) => authenticatedApi.get(`${base}/${id}/report/`);
export const searchBroadcastRecipients = (q) =>
  authenticatedApi.get(`${base}/recipients/search/`, { params: { q } });
export const fetchBroadcastTemplates = () => authenticatedApi.get(`${base}/templates/`);
export const createBroadcastTemplate = (payload) => authenticatedApi.post(`${base}/templates/`, payload);
export const updateBroadcastTemplate = (id, payload) =>
  authenticatedApi.patch(`${base}/templates/${id}/`, payload);
export const deleteBroadcastTemplate = (id) => authenticatedApi.delete(`${base}/templates/${id}/`);
