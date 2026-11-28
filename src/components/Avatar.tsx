import { safeImageUrl } from "../lib/format";

/** アイコン。画像がなければ名前の1文字目を丸の中に出す（画像の読み込みを待たない）。 */
export function Avatar({ url, name, size = 40 }: { url?: string; name: string; size?: number }) {
  const src = url ? safeImageUrl(url) : undefined;
  const style = { width: size, height: size, fontSize: size * 0.45 };
  return src ? (
    <img className="avatar" src={src} alt="" width={size} height={size} style={style} loading="lazy" decoding="async" />
  ) : (
    <span className="avatar" style={style} aria-hidden="true">
      {[...name][0] ?? "?"}
    </span>
  );
}
