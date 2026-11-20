import { API_URL } from "../../apiConfig";
import authenticatedApi from "../../auth/authenticatedApi";

const BASE = `${API_URL}/admin/ceo-signature`;

const asArray = (v) => (Array.isArray(v) ? v : []);

export async function fetchSigningAssets() {
  const { data } = await authenticatedApi.get(`${BASE}/assets/`);
  return {
    stamp: data && data.stamp && typeof data.stamp === "object" ? data.stamp : null,
    signature:
      data && data.signature && typeof data.signature === "object"
        ? data.signature
        : null,
  };
}

export async function uploadSignature(file) {
  const form = new FormData();
  form.append("signature", file);
  const { data } = await authenticatedApi.post(`${BASE}/assets/signature/`, form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data;
}

export async function fetchDocuments(status) {
  const query = status ? `?status=${encodeURIComponent(status)}` : "";
  const { data } = await authenticatedApi.get(`${BASE}/documents/${query}`);
  return asArray(data?.documents);
}

export async function uploadDocument({ title, category, file }) {
  const form = new FormData();
  form.append("title", title);
  form.append("category", category || "other");
  form.append("file", file);
  const { data } = await authenticatedApi.post(`${BASE}/documents/`, form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data;
}

export async function archiveDocument(id) {
  const { data } = await authenticatedApi.delete(`${BASE}/documents/${id}/`);
  return data;
}

export function documentFileUrl(id) {
  return `${BASE}/documents/${id}/file/`;
}

export function versionFileUrl(docId, versionId) {
  return `${BASE}/documents/${docId}/versions/${versionId}/file/`;
}

export async function fetchDocumentPdf(id) {
  const { data } = await authenticatedApi.get(documentFileUrl(id), {
    responseType: "blob",
  });
  return data;
}

export async function signDocument(id, { placements, confirmation }) {
  const { data } = await authenticatedApi.post(`${BASE}/documents/${id}/sign/`, {
    placements,
    confirmation,
  });
  return data;
}
