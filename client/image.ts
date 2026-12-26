// Lane: G — Client-side image orientation handling, resizing (long edge 2200px), JPEG 0.85 compression (< 3 MB), and preview URLs.
import { ApiError } from "@/client/api";

export const MAX_LONG_EDGE_PX = 2200;
export const DEFAULT_JPEG_QUALITY = 0.85;
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

export interface ProcessedBillImage {
  blob: Blob;
  previewUrl: string;
  width: number;
  height: number;
}

type DecodedSource =
  | { kind: "bitmap"; bitmap: ImageBitmap; width: number; height: number }
  | { kind: "element"; element: HTMLImageElement; width: number; height: number };

async function decodeWithElement(blob: Blob): Promise<DecodedSource> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new ApiError("bad_image", undefined, "Could not load image."));
      el.src = objectUrl;
    });
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (width <= 0 || height <= 0) {
      throw new ApiError("bad_image", undefined, "Image has zero dimensions.");
    }
    return { kind: "element", element: img, width, height };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function decodeImageSource(blob: Blob): Promise<DecodedSource> {
  if (blob.size === 0) {
    throw new ApiError("bad_image", undefined, "Selected file is empty.");
  }

  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(blob, {
        imageOrientation: "from-image",
      });
      if (bitmap.width > 0 && bitmap.height > 0) {
        return {
          kind: "bitmap",
          bitmap,
          width: bitmap.width,
          height: bitmap.height,
        };
      }
      bitmap.close();
    } catch {
      // Fall back to HTMLImageElement if imageOrientation option or format is unsupported
    }
  }

  return decodeWithElement(blob);
}

function encodeCanvasToJpeg(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (!result || result.size === 0) {
          reject(new ApiError("bad_image", undefined, "JPEG encoding failed."));
          return;
        }
        resolve(result);
      },
      "image/jpeg",
      quality,
    );
  });
}

function renderToCanvas(
  source: DecodedSource,
  targetWidth: number,
  targetHeight: number,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new ApiError("bad_image", undefined, "Canvas 2D context unavailable.");
  }

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  if (source.kind === "bitmap") {
    ctx.drawImage(source.bitmap, 0, 0, targetWidth, targetHeight);
  } else {
    ctx.drawImage(source.element, 0, 0, targetWidth, targetHeight);
  }

  return canvas;
}

export async function processBillImage(
  file: Blob,
): Promise<ProcessedBillImage> {
  const source = await decodeImageSource(file);

  try {
    const longEdge = Math.max(source.width, source.height);
    const initialScale =
      longEdge > MAX_LONG_EDGE_PX ? MAX_LONG_EDGE_PX / longEdge : 1;

    let targetWidth = Math.max(1, Math.round(source.width * initialScale));
    let targetHeight = Math.max(1, Math.round(source.height * initialScale));
    let canvas = renderToCanvas(source, targetWidth, targetHeight);

    const qualities = [DEFAULT_JPEG_QUALITY, 0.75, 0.65, 0.55];
    let encoded = await encodeCanvasToJpeg(canvas, qualities[0]);

    for (let i = 1; i < qualities.length && encoded.size > MAX_IMAGE_BYTES; i++) {
      encoded = await encodeCanvasToJpeg(canvas, qualities[i]);
    }

    if (encoded.size > MAX_IMAGE_BYTES) {
      for (const downscale of [0.8, 0.65]) {
        targetWidth = Math.max(1, Math.round(targetWidth * downscale));
        targetHeight = Math.max(1, Math.round(targetHeight * downscale));
        canvas = renderToCanvas(source, targetWidth, targetHeight);
        encoded = await encodeCanvasToJpeg(canvas, 0.75);
        if (encoded.size <= MAX_IMAGE_BYTES) break;
      }
    }

    if (encoded.size > MAX_IMAGE_BYTES) {
      throw new ApiError("bad_image", undefined, "Image still exceeds 3 MB.");
    }

    const previewUrl = URL.createObjectURL(encoded);
    return {
      blob: encoded,
      previewUrl,
      width: targetWidth,
      height: targetHeight,
    };
  } finally {
    if (source.kind === "bitmap") {
      source.bitmap.close();
    }
  }
}

export async function fetchSampleBillBlob(
  signal?: AbortSignal,
): Promise<Blob> {
  let response: Response;
  try {
    response = await fetch("/sample-bill.jpg", { signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError("upstream", undefined, "Could not load sample bill.");
  }

  if (!response.ok) {
    throw new ApiError("upstream", response.status, "Sample bill not found.");
  }

  return response.blob();
}
