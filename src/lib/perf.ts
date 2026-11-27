// 画面遷移の時間を測る。記録は直近100件だけ保持する（行き来しても増え続けない）。
// 将来は /api/v1/metrics に送って性能ダッシュボードに出す。

export interface NavSample {
  path: string;
  ms: number;
  at: number;
}

const MAX = 100;
const samples: NavSample[] = [];

export function recordNavigation(path: string, ms: number) {
  samples.push({ path, ms, at: Date.now() });
  if (samples.length > MAX) samples.splice(0, samples.length - MAX);
  if (import.meta.env.DEV) console.debug(`[perf] ${path} ${ms.toFixed(1)}ms`);
}

export function navigationSamples(): readonly NavSample[] {
  return samples;
}

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)]!;
}
