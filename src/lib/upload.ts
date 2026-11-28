// 商品画像のアップロード。出品画面から動的 import される（初回表示にも、ログイン処理にも含まれない）。
//
// 速さのための工夫:
// - スマホの写真（数MB）を、送る前に長辺 1280px の WebP（だいたい 100〜300KB）に縮める
//   → アップロードが速く、一覧・詳細の表示も速くなる
// - 画像を選んだ瞬間にアップロードを始める（フォームを書いている間に終わる）
import { getStorage, ref, uploadBytes, getDownloadURL } from "@firebase/storage";
import { firebaseEnabled, loadFirebase } from "./auth";
import { shrinkImage } from "./image";

/** 1枚アップロードして、表示用の https URL を返す。 */
export async function uploadItemImage(file: File, signal?: AbortSignal, maxEdge?: number): Promise<string> {
  const blob = await shrinkImage(file, maxEdge);
  signal?.throwIfAborted();
  return uploadBlob(blob, file.name, signal);
}

/** 一覧のカード用の小さい画像の長辺。カードは表示幅が最大 230px 前後なので、高解像度の画面（2倍）でも足りる大きさ。 */
export const THUMB_EDGE = 480;

/**
 * 商品画像を、元の大きさ（長辺1280px）と一覧用の小さい画像（長辺480px）の2つにして並行して送る。
 * 小さい画像は1枚数十KBで、一覧を開いたときの転送量を大きく減らす（11/28 の計測で初回 916KB の大半が画像だった）。
 * 小さい画像だけ失敗しても出品はできる（一覧は元の画像を使う）。
 */
export async function uploadItemImageWithThumb(file: File, signal?: AbortSignal): Promise<{ url: string; thumb?: string }> {
  const thumb = shrinkImage(file, THUMB_EDGE)
    .then((b) => uploadBlob(b, `thumb-${file.name}`, signal))
    .catch(() => undefined);
  const url = await uploadItemImage(file, signal);
  return { url, thumb: await thumb };
}

async function uploadBlob(blob: Blob, name: string, signal?: AbortSignal): Promise<string> {
  if (!firebaseEnabled) {
    // 開発モード: 置き場がないので、見た目確認用の固定画像を返す（メモリモードのバックエンドは https なら通す）
    return `https://placehold.co/600x600.webp?text=${encodeURIComponent(name.slice(0, 12))}`;
  }
  const fb = await loadFirebase();
  const uid = fb.currentUid();
  if (!uid) throw new Error("not signed in");
  const ext = blob.type === "image/webp" ? "webp" : "jpg";
  // ファイル名は推測できない乱数にする（Storage のルールで、自分のフォルダにしか書けない）
  const path = `items/${uid}/${crypto.randomUUID()}.${ext}`;
  const r = ref(getStorage(fb.app), path);
  await uploadBytes(r, blob, {
    contentType: blob.type,
    // 同じ URL の中身は変わらない（上書き禁止のルール）ので、ブラウザに長く覚えさせる
    cacheControl: "public, max-age=31536000, immutable",
  });
  signal?.throwIfAborted();
  return getDownloadURL(r);
}

/** アイコン用。表示は最大 96px なので、長辺 256px（高解像度の画面向けに約2.5倍）に縮める（数KB〜十数KB）。 */
export function uploadAvatar(file: File, signal?: AbortSignal): Promise<string> {
  return uploadItemImage(file, signal, 256);
}
