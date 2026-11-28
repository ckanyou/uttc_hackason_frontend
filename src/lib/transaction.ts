// 取引の進み方（バックエンドの internal/domain/transaction.go の遷移表と同じ）。
import type { Role, TxStatus } from "./api";

export const STEPS: { status: TxStatus; label: string }[] = [
  { status: "paid", label: "購入" },
  { status: "handed_over", label: "受け渡し" },
  { status: "completed", label: "受け取り・取引完了" },
];

export const statusLabel: Record<TxStatus, string> = {
  paid: "受け渡し待ち",
  handed_over: "受け取り待ち",
  buyer_reviewed: "完了待ち", // 以前の流れ（購入者の評価済み）で止まっている取引
  completed: "取引完了",
  canceled: "キャンセル済み",
};

type Action = "handover" | "complete" | "cancel";

/** いまの状態で、その立場の人ができること。 */
export function actionsFor(status: TxStatus, role: Role): Action[] {
  const out: Action[] = [];
  if (status === "paid" && role === "seller") out.push("handover");
  if ((status === "handed_over" && role === "buyer") || (status === "buyer_reviewed" && role === "seller")) out.push("complete");
  if (status === "paid") out.push("cancel"); // 受け渡し前なら、どちらからでも取り消せる
  return out;
}

/** 取引コメントを書ける状態か（受け渡しが済んだ後。バックエンドの TxStatus.CanComment と同じ）。 */
export const canComment = (status: TxStatus) => status === "handed_over" || status === "buyer_reviewed" || status === "completed";

/** STEPS の中で何番目まで終わっているか（キャンセルは -1。以前の流れの「評価済み」は受け渡しの段）。 */
export function stepIndex(status: TxStatus): number {
  return STEPS.findIndex((s) => s.status === (status === "buyer_reviewed" ? "handed_over" : status));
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
      return mine ? "商品を受け取ったら「受け取り完了」を押してください。取引が完了します。" : "購入者の受け取り完了を待っています。";
    case "buyer_reviewed":
      return mine ? "購入者が受け取りました。「受け取り完了」を押すと取引完了です。" : "出品者の完了を待っています。";
    case "completed":
      return "取引が完了しました。ありがとうございました。よければ相手にコメントを書きましょう。";
    case "canceled":
      return "この取引はキャンセルされました。";
  }
}
