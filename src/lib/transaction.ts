// 取引の進み方（バックエンドの internal/domain/transaction.go の遷移表と同じ）。
import type { Role, TxStatus } from "./api";

export const STEPS: { status: TxStatus; label: string }[] = [
  { status: "paid", label: "購入" },
  { status: "handed_over", label: "受け渡し" },
  { status: "buyer_reviewed", label: "購入者の評価" },
  { status: "completed", label: "取引完了" },
];

export const statusLabel: Record<TxStatus, string> = {
  paid: "受け渡し待ち",
  handed_over: "購入者の評価待ち",
  buyer_reviewed: "出品者の評価待ち",
  completed: "取引完了",
  canceled: "キャンセル済み",
};

export const ratingLabel: Record<number, string> = { 3: "良い", 2: "普通", 1: "残念" };

/** いまの状態で、その立場の人ができること。 */
export function actionsFor(status: TxStatus, role: Role): ("handover" | "review" | "cancel")[] {
  const out: ("handover" | "review" | "cancel")[] = [];
  if (status === "paid" && role === "seller") out.push("handover");
  if ((status === "handed_over" && role === "buyer") || (status === "buyer_reviewed" && role === "seller")) out.push("review");
  if (status === "paid") out.push("cancel"); // 受け渡し前なら、どちらからでも取り消せる
  return out;
}

/** STEPS の中で何番目まで終わっているか（キャンセルは -1）。 */
export function stepIndex(status: TxStatus): number {
  return STEPS.findIndex((s) => s.status === status);
}

/** その状態での、それぞれの立場への案内。 */
export function guidance(status: TxStatus, role: Role): string {
  const mine = actionsFor(status, role).filter((a) => a !== "cancel").length > 0;
  switch (status) {
    case "paid":
      return mine
        ? "購入されました。メッセージで受け渡しの日時と場所を決め、渡し終わったら「受け渡し完了」を押してください。"
        : "購入しました。メッセージで受け渡しの日時と場所を決めましょう。";
    case "handed_over":
      return mine ? "商品を受け取ったら、出品者を評価してください。" : "購入者の評価を待っています。";
    case "buyer_reviewed":
      return mine ? "購入者から評価が届きました。購入者を評価すると取引完了です。" : "出品者の評価を待っています。";
    case "completed":
      return "取引が完了しました。ありがとうございました。";
    case "canceled":
      return "この取引はキャンセルされました。";
  }
}
