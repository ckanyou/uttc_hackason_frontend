import { t } from "./i18n";
// 画像の縮小（ブラウザ内で完結。外部サービスに送らない）。

export const MAX_EDGE = 1280;
export const MAX_INPUT_BYTES = 20 * 1024 * 1024; // 元の写真がこれより大きければ断る
export const MAX_OUTPUT_BYTES = 5 * 1024 * 1024; // Storage のルールの上限と同じ

/** 縦横比を保ったまま、長辺が max 以下になる大きさ（拡大はしない）。 */
export function fitWithin(w: number, h: number, max = MAX_EDGE): { w: number; h: number } {
  const scale = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** 写真を WebP（非対応のブラウザでは JPEG）に縮める。EXIF の向きは反映し、位置情報などは落ちる。 */
export async function shrinkImage(file: File, maxEdge = MAX_EDGE): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp|heic|heif|gif|avif)$/.test(file.type)) throw new Error(t("画像ファイルを選んでください"));
  if (file.size > MAX_INPUT_BYTES) throw new Error(t("画像が大きすぎます（20MBまで）"));

  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const { w, h } = fitWithin(bmp.width, bmp.height, maxEdge);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error(t("画像を処理できませんでした"));
    ctx.drawImage(bmp, 0, 0, w, h);

    let out = await toBlob(canvas, "image/webp", 0.82);
    // Safari などは WebP で書き出せず PNG を返すので、そのときは JPEG にする
    if (!out || out.type !== "image/webp") out = await toBlob(canvas, "image/jpeg", 0.85);
    if (!out) throw new Error(t("画像を処理できませんでした"));
    if (out.size > MAX_OUTPUT_BYTES) throw new Error(t("画像が大きすぎます"));
    return out;
  } finally {
    bmp.close(); // 画像のメモリをすぐ返す（何枚選び直しても溜まらない）
  }
}
