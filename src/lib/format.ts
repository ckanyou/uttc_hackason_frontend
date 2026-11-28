import { numberFmt } from "./i18n";

const YEN = { style: "currency", currency: "JPY" } as const;

export function formatPrice(n: number): string {
  return numberFmt(YEN).format(n);
}

/** 画像 URL は https のものだけ使う（javascript: などを描画しない）。 */
export function safeImageUrl(u: string | undefined): string | undefined {
  if (!u) return undefined;
  try {
    return new URL(u).protocol === "https:" ? viaCdn(u) : undefined;
  } catch {
    return undefined;
  }
}

// ---- 画像の CDN ----
// 自分のバケットの画像は、同じオリジンの /img/… で読む。vercel.json がそれを Firebase Storage へ転送し、
// 応答を Vercel の CDN（東京など利用者に近い拠点）に1年キャッシュする。同じオリジンなので、
// Storage への接続（DNS・TLS）を新しく張る待ち時間もなくなる。
// CDN 経由で読めなかった画像は、元の URL に自動で切り替える（installCdnFallback）。
const STORAGE = "https://firebasestorage.googleapis.com/v0/b/";
/** vercel.json の転送先と同じバケット（ほかのバケットは転送しない＝何でも中継する道にしない） */
export const CDN_BUCKET = "uttc-c10-kamigaki-dc25ac.firebasestorage.app";
const CDN_PREFIX = `${STORAGE}${CDN_BUCKET}/o/`;
let cdnOn =
  (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined) === CDN_BUCKET && import.meta.env.VITE_IMAGE_CDN !== "0";

/** 自分のバケットの画像なら CDN の URL（/img/…）にする。それ以外はそのまま。 */
export function viaCdn(u: string, on = cdnOn): string {
  return on && u.startsWith(CDN_PREFIX) ? `/img/${u.slice(CDN_PREFIX.length)}` : u;
}

/** CDN の URL から元の URL に戻す（CDN の URL でなければ undefined）。 */
export function fromCdn(src: string, origin = globalThis.location?.origin ?? ""): string | undefined {
  const path = src.startsWith(origin + "/img/") ? src.slice(origin.length) : src;
  return path.startsWith("/img/") ? CDN_PREFIX + path.slice(5) : undefined;
}

/** CDN 経由の画像が読めなかったら元の URL で読み直し、以後の画像は最初から元の URL にする。 */
export function installCdnFallback(doc: Document = document) {
  doc.addEventListener(
    "error",
    (e) => {
      const img = e.target;
      if (!(img instanceof HTMLImageElement) || img.dataset.cdnFallback) return;
      const orig = fromCdn(img.src);
      if (!orig) return;
      cdnOn = false;
      img.dataset.cdnFallback = "1";
      img.src = orig;
    },
    true, // 画像の error は泡立たないので、捕まえる段階で受け取る
  );
}
