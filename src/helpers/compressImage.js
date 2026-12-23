// Makes a phone photo a smaller file before it is uploaded, without changing how it looks.
//
// A phone photo is 3-10 MB. It is redrawn with every pixel kept (a normal 12-megapixel
// photo, 4032 px across, is not made smaller at all; only a giant 48-megapixel one is
// brought down to that same detail) and saved again as a JPEG at a high quality. That
// is the same picture in a file that is usually half the size or less. The new file is
// kept only when it really is smaller; otherwise the original goes up untouched.
//
// Only JPEG photos are touched. A PDF, a PNG (a screenshot: lossless on purpose), a
// HEIC photo (a browser cannot draw it) and anything small are returned as they came.
// The redraw drops the photo's hidden details (camera, GPS, time taken), and the
// picture is turned upright, so it looks the same wherever it is opened.

/** The longest side, in pixels. A 12-megapixel photo (4032 x 3024) is kept whole; a 48-megapixel one (8064 x 6048) becomes 4096 x 3072. */
export const MAX_SIDE = 4096;
/**
 * JPEG qualities to try, best first. 0.85 is the usual "high" setting - no difference to the eye at
 * normal viewing. Safari saves bigger files than Chrome at the same number, so when the first try comes
 * out larger than the original, 0.7 (about as faithful there) is tried once; it is never lower.
 */
export const QUALITIES = [0.85, 0.7];
/** Files under this are already small: left alone. */
export const MIN_BYTES = 400 * 1024;
/** The result is kept only when it is at most this share of the original. */
export const KEEP_UNDER = 0.85;

/** A JPEG photo, by its type (or its name, when the phone gives no type). */
export const isJpeg = (file) => /^image\/jpe?g$/i.test(file?.type || "") || (!file?.type && /\.jpe?g$/i.test(file?.name || ""));

/** The size to draw at: the same shape, the longest side at most `maxSide`, never larger than the original. */
export function fitWithin(width, height, maxSide = MAX_SIDE) {
  const longest = Math.max(width, height);
  if (!(longest > maxSide)) return { width, height };
  const scale = maxSide / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * What to do with a redrawn photo of `after` bytes against an original of `before`:
 * "keep" it (clearly smaller), "retry" at the next quality (it came out larger than the original), or
 * "stop" and send the original (a little smaller is not worth a lower quality).
 */
export function judge(before, after) {
  if (!(after > 0)) return "stop";
  if (after <= before * KEEP_UNDER) return "keep";
  return after > before ? "retry" : "stop";
}

const drawn = (file) =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    // Browsers turn a photo upright from its camera tag when they draw it, so the size read here is the upright one.
    img.onload = () => resolve({ img, url });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("The photo could not be read."));
    };
    img.src = url;
  });

/**
 * The photo to upload: a smaller copy of it, or the same file when it cannot be made smaller
 * (or is not a JPEG photo). It never fails - any problem gives the original back.
 */
export async function compressImage(file) {
  if (!file || !isJpeg(file) || file.size < MIN_BYTES) return file;
  let url = "";
  try {
    const loaded = await drawn(file);
    url = loaded.url;
    const { width, height } = fitWithin(loaded.img.naturalWidth, loaded.img.naturalHeight);
    if (!width || !height) return file;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(loaded.img, 0, 0, width, height);
    for (const quality of QUALITIES) {
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      const verdict = blob ? judge(file.size, blob.size) : "stop";
      if (verdict === "keep") return new File([blob], file.name, { type: "image/jpeg", lastModified: file.lastModified });
      if (verdict === "stop") break;
    }
    return file;
  } catch {
    return file;
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}
