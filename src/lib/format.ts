const yen = new Intl.NumberFormat("ja-JP", { style: "currency", currency: "JPY" });

export function formatPrice(n: number): string {
  return yen.format(n);
}

/** 画像 URL は https のものだけ使う（javascript: などを描画しない）。 */
export function safeImageUrl(u: string | undefined): string | undefined {
  if (!u) return undefined;
  try {
    return new URL(u).protocol === "https:" ? u : undefined;
  } catch {
    return undefined;
  }
}
