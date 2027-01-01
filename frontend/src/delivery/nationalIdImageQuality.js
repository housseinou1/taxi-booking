import { tr } from "../i18nText";
/**
 * Client-side National ID photo quality checks (canvas heuristics).
 * Green check only when checks pass — never merely because a file was chosen.
 * Server re-validates with Pillow; OCR soft-check never rejects alone.
 */

const MIN_WIDTH = 640;
const MIN_HEIGHT = 400;
const MIN_SHARPNESS = 45;
const MIN_BRIGHTNESS = 38;
const MAX_BRIGHTNESS = 225;
const MAX_GLARE_RATIO = 0.18;
const MIN_EDGE_RATIO = 0.012;

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(tr("ui.could_not_read_this_image", "Could not read this image.")));
    };
    img.src = url;
  });
}

function sampleGrayPixels(img, maxSide = 640) {
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);
  const gray = new Float32Array(width * height);
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    gray[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  }
  return { gray, width, height };
}

function mean(values) {
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) sum += values[i];
  return sum / (values.length || 1);
}

function laplacianVariance(gray, width, height) {
  let sum = 0;
  let sumSq = 0;
  let count = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x;
      const v =
        -gray[i - width - 1] -
        gray[i - width] -
        gray[i - width + 1] -
        gray[i - 1] +
        8 * gray[i] -
        gray[i + 1] -
        gray[i + width - 1] -
        gray[i + width] -
        gray[i + width + 1];
      sum += v;
      sumSq += v * v;
      count += 1;
    }
  }
  if (!count) return 0;
  const m = sum / count;
  return sumSq / count - m * m;
}

function glareRatio(gray) {
  let bright = 0;
  for (let i = 0; i < gray.length; i += 1) {
    if (gray[i] >= 250) bright += 1;
  }
  return bright / (gray.length || 1);
}

function edgeRatio(gray, width, height) {
  let strong = 0;
  let count = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x;
      const gx = gray[i + 1] - gray[i - 1];
      const gy = gray[i + width] - gray[i - width];
      const mag = Math.abs(gx) + Math.abs(gy);
      if (mag > 40) strong += 1;
      count += 1;
    }
  }
  return strong / (count || 1);
}

function borderContrast(gray, width, height) {
  const border = Math.max(2, Math.floor(Math.min(width, height) / 40));
  let borderSum = 0;
  let borderCount = 0;
  let interiorSum = 0;
  let interiorCount = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const v = gray[y * width + x];
      const onBorder =
        x < border || y < border || x >= width - border || y >= height - border;
      if (onBorder) {
        borderSum += v;
        borderCount += 1;
      } else {
        interiorSum += v;
        interiorCount += 1;
      }
    }
  }
  const bMean = borderSum / (borderCount || 1);
  const iMean = interiorSum / (interiorCount || 1);
  return Math.abs(iMean - bMean);
}

/**
 * @param {File|Blob} file
 * @returns {Promise<{passed: boolean, messages: string[], checks: object, previewUrl?: string}>}
 */
export async function analyzeNationalIdImageFile(file) {
  if (!file) {
    return { passed: false, messages: ["No photo selected."], checks: {} };
  }
  const type = (file.type || "").toLowerCase();
  const name = (file.name || "").toLowerCase();
  if (type === "application/pdf" || name.endsWith(".pdf")) {
    return {
      passed: false,
      messages: ["National ID photos must be JPEG or PNG images (not PDF)."],
      checks: {},
    };
  }

  let img;
  try {
    img = await loadImageFromFile(file);
  } catch {
    return {
      passed: false,
      messages: ["Could not read this image. Please retake the photo."],
      checks: {},
    };
  }

  const messages = [];
  const checks = { width: img.width, height: img.height };
  if (img.width < MIN_WIDTH || img.height < MIN_HEIGHT) {
    messages.push("Move the camera closer so the National ID fills more of the frame.");
  }

  const { gray, width, height } = sampleGrayPixels(img);
  const sharpness = laplacianVariance(gray, width, height);
  const brightness = mean(gray);
  const glare = glareRatio(gray);
  const edges = edgeRatio(gray, width, height);
  const crop = borderContrast(gray, width, height);
  checks.sharpness = Math.round(sharpness * 100) / 100;
  checks.brightness = Math.round(brightness * 100) / 100;
  checks.glare_ratio = Math.round(glare * 10000) / 10000;
  checks.edge_ratio = Math.round(edges * 10000) / 10000;
  checks.border_contrast = Math.round(crop * 100) / 100;

  if (sharpness < MIN_SHARPNESS) {
    messages.push("Photo is too blurry. Please retake it.");
  }
  if (brightness < MIN_BRIGHTNESS) {
    messages.push("Improve lighting and try again.");
  } else if (brightness > MAX_BRIGHTNESS) {
    messages.push("Photo is too bright. Reduce glare or move away from strong light.");
  }
  if (glare > MAX_GLARE_RATIO) {
    messages.push("Avoid reflections on the document.");
  }
  if (edges < MIN_EDGE_RATIO) {
    messages.push(
      "Image does not appear to contain an identity document. Center the National ID and try again."
    );
  }
  if (crop < 6 && edges < MIN_EDGE_RATIO * 2) {
    messages.push("Make sure all four corners are visible.");
  }

  const passed = messages.length === 0;
  return {
    passed,
    messages: passed ? ["Photo is clear and readable."] : messages,
    checks,
  };
}

export function dataUrlToFile(dataUrl, filename = "national-id.jpg") {
  const [header, data] = String(dataUrl || "").split(",");
  const mime = /data:(.*?);/.exec(header)?.[1] || "image/jpeg";
  const binary = atob(data || "");
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new File([bytes], filename, { type: mime });
}

export const NATIONAL_ID_SIDE_KEYS = ["national_id_front", "national_id_back"];

export function isNationalIdSideKey(key = "") {
  return NATIONAL_ID_SIDE_KEYS.includes(String(key || ""));
}
