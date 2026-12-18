/**
 * Phone photos are often 4–12 MB. Textract reads handwriting well at ~2000px,
 * so shrink in the browser before upload: faster on mobile data and well under
 * the API's request size limit.
 */
const MAX_EDGE = 2000;
const TARGET_BYTES = 900 * 1024;

export interface PreparedImage {
  /** Base64 JPEG without the "data:" prefix, ready for the scanPage call. */
  base64: string;
  /** Object URL for showing the photo next to the parsed rows. */
  previewUrl: string;
  bytes: number;
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Could not read that photo."))),
      "image/jpeg",
      quality,
    ),
  );
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^;]+;base64,/, ""));
    reader.onerror = () => reject(new Error("Could not read that photo."));
    reader.readAsDataURL(blob);
  });
}

export async function prepareImage(file: File): Promise<PreparedImage> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Choose a photo of the notebook page.");
  }

  // "from-image" applies the phone's rotation flag, so portrait photos aren't read sideways.
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't process photos.");
  ctx.fillStyle = "#fff"; // transparent PNGs become white paper, not black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  let quality = 0.88;
  let blob = await canvasToBlob(canvas, quality);
  while (blob.size > TARGET_BYTES && quality > 0.5) {
    quality -= 0.1;
    blob = await canvasToBlob(canvas, quality);
  }

  return {
    base64: await blobToBase64(blob),
    previewUrl: URL.createObjectURL(blob),
    bytes: blob.size,
  };
}
