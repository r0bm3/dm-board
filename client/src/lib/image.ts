/** Downscale (max 4096px edge) and re-encode to WebP before storing. Keeps the original if it's already smaller. */
export async function compressImage(file: File, maxEdge = 4096, quality = 0.85): Promise<{ file: File; before: number; after: number; width: number; height: number }> {
  const before = file.size;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
    const blob: Blob | null = await new Promise((r) => canvas.toBlob(r, "image/webp", quality));
    if (!blob || blob.type !== "image/webp" || (blob.size >= before && scale === 1)) return { file, before, after: before, width: w, height: h };
    return { file: new File([blob], file.name.replace(/\.[^.]+$/, "") + ".webp", { type: "image/webp" }), before, after: blob.size, width: w, height: h };
  } catch {
    return { file, before, after: before, width: 0, height: 0 };
  }
}

export const fmtBytes = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(2)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : n >= 1e3 ? `${(n / 1e3).toFixed(0)} KB` : `${n} B`);
