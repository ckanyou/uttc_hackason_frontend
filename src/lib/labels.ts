import type { Condition } from "./api";

export const CONDITIONS: { value: Condition; label: string }[] = [
  { value: "new", label: "新品・未使用" },
  { value: "like_new", label: "未使用に近い" },
  { value: "good", label: "目立った傷や汚れなし" },
  { value: "fair", label: "やや傷や汚れあり" },
  { value: "poor", label: "傷や汚れあり" },
  { value: "bad", label: "全体的に状態が悪い" },
];

export const conditionLabel: Record<string, string> = Object.fromEntries(CONDITIONS.map((c) => [c.value, c.label]));
