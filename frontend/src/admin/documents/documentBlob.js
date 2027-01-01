import { tr } from "../../i18nText";
/** Normalize authenticated document blobs so the browser can preview them. */

const JPEG = [0xff, 0xd8, 0xff];
const PNG = [0x89, 0x50, 0x4e, 0x47];
const PDF = [0x25, 0x50, 0x44, 0x46];

function startsWith(bytes, signature) {
  return signature.every((value, index) => bytes[index] === value);
}

export function sniffBlobMime(bytes, fallback = "") {
  if (startsWith(bytes, JPEG)) return "image/jpeg";
  if (startsWith(bytes, PNG)) return "image/png";
  if (startsWith(bytes, PDF)) return "application/pdf";
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  const type = String(fallback || "").split(";")[0].trim().toLowerCase();
  if (["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(type)) {
    return type;
  }
  return type || "application/octet-stream";
}

async function readBlobHeader(blob) {
  const slice = blob.slice(0, 16);
  if (slice && typeof slice.arrayBuffer === "function") {
    return new Uint8Array(await slice.arrayBuffer());
  }
  const buffer = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error("Could not read the document."));
    reader.readAsArrayBuffer(slice);
  });
  return new Uint8Array(buffer);
}

export async function readBlobBuffer(blob) {
  if (blob && typeof blob.arrayBuffer === "function") {
    return blob.arrayBuffer();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error("Could not read the document."));
    reader.readAsArrayBuffer(blob);
  });
}

async function readBlobErrorMessage(blob) {
  try {
    const text = typeof blob.text === "function" ? await blob.text() : "";
    if (!text) return "";
    const payload = JSON.parse(text);
    return payload?.detail || payload?.error || payload?.message || "";
  } catch {
    return "";
  }
}

export async function ensureDocumentBlob(blob) {
  if (!blob) throw new Error("No document file was returned.");
  const type = String(blob.type || "").split(";")[0].trim().toLowerCase();
  if (type.includes("json") || type.startsWith("text/")) {
    const message = await readBlobErrorMessage(blob);
    throw new Error(message || tr("driverDocuments.accessError", "The document could not be opened securely."));
  }
  const header = await readBlobHeader(blob);
  if (header[0] === 0x7b || header[0] === 0x5b) {
    const message = await readBlobErrorMessage(blob);
    if (message) throw new Error(message);
  }
  return blob;
}

export async function normalizeDocumentBlob(blob) {
  const fileBlob = await ensureDocumentBlob(blob);
  const header = await readBlobHeader(fileBlob);
  const mime = sniffBlobMime(header, fileBlob.type);
  if (fileBlob.type === mime) return fileBlob;
  return new Blob([fileBlob], { type: mime });
}

export function isImageMime(mime) {
  return String(mime || "").startsWith("image/");
}

export function isPdfMime(mime) {
  return String(mime || "") === "application/pdf";
}
