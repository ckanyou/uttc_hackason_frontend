import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { api, ApiError, type ReportReason } from "../lib/api";
import { t } from "../lib/i18n";

// 表示の順番。文言は日本語のまま置き、表示するときに訳す（読み込み時に訳すと言語が固まる）
const REASONS: { value: ReportReason; label: string }[] = [
  { value: "prohibited", label: "出品が禁止されているもの" },
  { value: "counterfeit", label: "偽物・コピー品の疑い" },
  { value: "fraud", label: "詐欺・アプリの外への誘導" },
  { value: "inappropriate", label: "不適切な画像・文章" },
  { value: "harassment", label: "嫌がらせ・迷惑な行為" },
  { value: "other", label: "その他" },
];
const MAX_DETAIL = 500;

/**
 * 商品・ユーザーの通報。ふだんは小さなリンクだけを出し、押すと理由を選ぶ欄が開く。
 * 同じ商品を別々の3人が通報すると、サーバーが自動で非公開にする（1人では消えない）。
 */
export function Report({ targetType, targetId }: { targetType: "item" | "user"; targetId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | "">("");
  const [detail, setDetail] = useState("");
  const send = useMutation({ mutationFn: () => api.report({ targetType, targetId, reason: reason as ReportReason, detail }) });

  if (send.isSuccess) {
    return (
      <p role="status" className="muted" style={{ fontSize: 14 }}>
        {t("通報を受け付けました。ご協力ありがとうございます。")}
      </p>
    );
  }
  if (!open) {
    return (
      <button type="button" className="linkish" style={{ color: "var(--c-sub)" }} onClick={() => setOpen(true)}>
        {targetType === "item" ? t("この商品を通報する") : t("このユーザーを通報する")}
      </button>
    );
  }
  const needDetail = reason === "other" && !detail.trim();
  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!reason || needDetail) return;
    send.mutate();
  }
  const err = send.error;
  return (
    <form onSubmit={onSubmit} style={{ border: "1px solid var(--c-line)", borderRadius: 8, padding: 16, margin: "8px 0", display: "grid", gap: 8 }}>
      <fieldset style={{ border: 0, padding: 0, margin: 0, display: "grid", gap: 4 }}>
        <legend style={{ fontWeight: 700, marginBottom: 4 }}>{t("通報の理由")}</legend>
        {REASONS.map((r) => (
          <label key={r.value} style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 44 }}>
            <input type="radio" name="report-reason" value={r.value} checked={reason === r.value} onChange={() => setReason(r.value)} />
            {t(r.label)}
          </label>
        ))}
      </fieldset>
      <label style={{ display: "grid", gap: 4 }}>
        <span>
          {t("詳しい内容")}
          <span className="muted">{reason === "other" ? t("（必須）") : t("（任意）")}</span>
        </span>
        <textarea value={detail} maxLength={MAX_DETAIL} rows={3} onChange={(e) => setDetail(e.target.value)} />
      </label>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>
        {t("通報した人の名前は、相手には知らされません。")}
      </p>
      {err && (
        <p className="err-inline" role="alert" style={{ margin: 0 }}>
          {err instanceof ApiError && err.status === 409
            ? t("すでに通報済みです。")
            : err instanceof ApiError && err.status === 403
              ? t("自分の商品・自分自身は通報できません。")
              : t("送信できませんでした。時間をおいて再度お試しください。")}
        </p>
      )}
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <button className="btn btn-sub" disabled={!reason || needDetail || send.isPending}>
          {send.isPending ? t("送信中…") : t("通報する")}
        </button>
        <button type="button" className="linkish" onClick={() => setOpen(false)}>
          {t("やめる")}
        </button>
      </div>
    </form>
  );
}
