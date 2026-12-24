import authenticatedApi from "../../auth/authenticatedApi";
import { API_URL } from "../../apiConfig";

const base = `${API_URL}/correspondence`;

export const fetchCorrespondenceDashboard = () => authenticatedApi.get(`${base}/dashboard/`);
export const fetchCorrespondenceCatalog = (language = "en") =>
  authenticatedApi.get(`${base}/catalog/`, { params: { language } });
export const fetchCorrespondenceLookups = () => authenticatedApi.get(`${base}/lookups/`);
export const fetchCorrespondenceIdentity = (language = "en") =>
  authenticatedApi.get(`${base}/identity/`, { params: { language } });
export const updateCorrespondenceIdentity = (payload) =>
  authenticatedApi.put(`${base}/identity/`, payload);
export const fetchCorrespondenceDocuments = (params = {}) =>
  authenticatedApi.get(`${base}/documents/`, { params });
export const fetchCorrespondenceDocument = (id) => authenticatedApi.get(`${base}/documents/${id}/`);
export const createCorrespondenceDocument = (payload) =>
  authenticatedApi.post(`${base}/documents/`, payload);
export const updateCorrespondenceDocument = (id, payload) =>
  authenticatedApi.patch(`${base}/documents/${id}/`, payload);
export const transitionCorrespondenceDocument = (id, status, reason = "") =>
  authenticatedApi.post(`${base}/documents/${id}/transition/`, { status, reason });
export const exportCorrespondenceDocuments = (params = {}) =>
  authenticatedApi.get(`${base}/documents/export/`, { params, responseType: "blob" });
export const downloadLetterheadPdf = (language = "en") =>
  authenticatedApi.get(`${base}/letterhead/pdf/`, { params: { language }, responseType: "blob" });
export const downloadLetterheadWord = (language = "en") =>
  authenticatedApi.get(`${base}/letterhead/word/`, { params: { language }, responseType: "blob" });
export const fetchStampUsage = () => authenticatedApi.get(`${base}/stamp/usage/`);
export const fetchStampPreview = () =>
  authenticatedApi.get(`${base}/stamp/preview/`, { responseType: "blob" });
export const fetchSignaturePreview = () =>
  authenticatedApi.get(`${base}/signature/preview/`, { responseType: "blob" });
export const downloadCorrespondencePdf = (id, { preview = false } = {}) =>
  authenticatedApi.get(`${base}/documents/${id}/pdf/`, {
    params: preview ? { preview: 1 } : {},
    responseType: "blob",
  });
export const downloadCorrespondenceWord = (id) =>
  authenticatedApi.get(`${base}/documents/${id}/word/`, { responseType: "blob" });
export const shareCorrespondenceDocument = (id, expiresInDays = 30) =>
  authenticatedApi.post(`${base}/documents/${id}/share/`, { expires_in_days: expiresInDays });
export const revokeCorrespondenceShare = (id) =>
  authenticatedApi.delete(`${base}/documents/${id}/share/`);
export const deleteCorrespondenceDocument = (id) =>
  authenticatedApi.delete(`${base}/documents/${id}/`);
export const voidCorrespondenceDocument = (id, payload) =>
  authenticatedApi.post(`${base}/documents/${id}/void/`, payload);
export const translateCorrespondenceFields = (payload) =>
  authenticatedApi.post(`${base}/translate/`, payload);
export const translateCorrespondenceDocument = (id, targetLanguage) =>
  authenticatedApi.post(`${base}/documents/${id}/translate/`, { target_language: targetLanguage });
export const sendCorrespondenceEmail = (id, payload) =>
  authenticatedApi.post(`${base}/documents/${id}/email/`, payload);
export const fetchSharedCorrespondence = (token) =>
  authenticatedApi.get(`${base}/shared/${token}/`);
export const createCustomTemplate = (payload) => authenticatedApi.post(`${base}/templates/`, payload);

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
