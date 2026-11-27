/**
 * Client-side passport-style employee ID photo quality checks (canvas heuristics).
 *
 * Green check only when checks pass — never merely because a file was chosen.
 * These checks evaluate clarity, lighting, framing, and resolution only.
 * They do NOT verify a person's identity.
 */

const MIN_WIDTH = 480;
const MIN_HEIGHT = 600;
const MIN_SHARPNESS = 40;
const MIN_BRIGHTNESS = 45;
const MAX_BRIGHTNESS = 220;
const MIN_ASPECT = 1.05; // height / width — portrait / passport-ish
const MAX_ASPECT = 1.55;
const MIN_BORDER_BRIGHTNESS = 140; // prefer light / white background
const MIN_CENTER_DETAIL = 18; // center should have more facial detail than flat bg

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
      reject(new Error("Could not read this image."));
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

function regionStats(gray, width, height, x0, y0, x1, y1) {
  let sum = 0;
  let sumSq = 0;
  let count = 0;
  const left = Math.max(0, Math.floor(x0));
  const top = Math.max(0, Math.floor(y0));
  const right = Math.min(width, Math.ceil(x1));
  const bottom = Math.min(height, Math.ceil(y1));
  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) {
      const v = gray[y * width + x];
      sum += v;
      sumSq += v * v;
      count += 1;
    }
  }
  if (!count) return { mean: 0, variance: 0 };
  const m = sum / count;
  return { mean: m, variance: sumSq / count - m * m };
}

function borderBrightness(gray, width, height) {
  const border = Math.max(2, Math.floor(Math.min(width, height) / 18));
  let sum = 0;
  let count = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const onBorder =
        x < border || y < border || x >= width - border || y >= height - border;
      if (!onBorder) continue;
      sum += gray[y * width + x];
      count += 1;
    }
  }
  return sum / (count || 1);
}

/**
 * @param {File|Blob} file
 * @returns {Promise<{passed: boolean, messages: string[], checks: object}>}
 */
export async function analyzePassportIdPhotoFile(file) {
  if (!file) {
    return { passed: false, messages: ["No ID photograph selected."], checks: {} };
  }

  const type = (file.type || "").toLowerCase();
  if (type && !/^image\/(jpeg|jpg|png)$/i.test(type)) {
    return {
      passed: false,
      messages: ["Use a JPEG or PNG passport-style photograph."],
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
  const aspect = img.height / (img.width || 1);
  const checks = {
    width: img.width,
    height: img.height,
    aspect: Math.round(aspect * 100) / 100,
  };

  if (img.width < MIN_WIDTH || img.height < MIN_HEIGHT) {
    messages.push(
      "Photo resolution is too low. Use a clearer head-and-shoulders photo (at least about 480×600)."
    );
  }

  if (aspect < MIN_ASPECT) {
    messages.push(
      "Use a front-facing portrait (head and shoulders). Landscape or full-body photos are not accepted."
    );
  } else if (aspect > MAX_ASPECT) {
    messages.push(
      "Frame the head and shoulders more tightly — the face should be centered in a passport-style crop."
    );
  }

  const { gray, width, height } = sampleGrayPixels(img);
  const sharpness = laplacianVariance(gray, width, height);
  const brightness = mean(gray);
  const border = borderBrightness(gray, width, height);
  const center = regionStats(
    gray,
    width,
    height,
    width * 0.28,
    height * 0.18,
    width * 0.72,
    height * 0.72
  );

  checks.sharpness = Math.round(sharpness * 100) / 100;
  checks.brightness = Math.round(brightness * 100) / 100;
  checks.border_brightness = Math.round(border * 100) / 100;
  checks.center_detail = Math.round(center.variance * 100) / 100;

  if (sharpness < MIN_SHARPNESS) {
    messages.push("Photo is too blurry. Hold steady and retake with sharper focus.");
  }
  if (brightness < MIN_BRIGHTNESS) {
    messages.push("Improve lighting so the face is clearly visible without heavy shadows.");
  } else if (brightness > MAX_BRIGHTNESS) {
    messages.push("Photo is overexposed. Reduce bright light behind or on the face and retake.");
  }
  if (border < MIN_BORDER_BRIGHTNESS) {
    messages.push(
      "Use a plain, preferably white or light-colored background behind the head and shoulders."
    );
  }
  if (center.variance < MIN_CENTER_DETAIL) {
    messages.push(
      "Face is not clearly centered or visible. Center the face, remove sunglasses, and retake."
    );
  }

  const passed = messages.length === 0;
  return {
    passed,
    messages: passed
      ? ["Passport-style photo quality checks passed. This does not verify identity."]
      : messages,
    checks,
  };
}

export const PASSPORT_PHOTO_REQUIREMENTS = [
  "Front-facing portrait with the face centered and clearly visible",
  "Head and shoulders properly framed (not a full-body photo)",
  "Plain, preferably white or light-colored background",
  "Good lighting and a sharp image — no sunglasses, heavy shadows, or blur",
];
