import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, type Item, type NegotiationAdvice } from "../lib/api";
import { formatPrice } from "../lib/format";
import { t } from "../lib/i18n";

/** 提案の見出し（何をすればよいかを一言で）。 */
function headline(a: NegotiationAdvice): string {
  switch (a.action) {
    case "propose":
      return t("{price} で頼んでみましょう", { price: formatPrice(a.price) });
    case "accept":
      return t("{price} で受けるのがおすすめです", { price: formatPrice(a.price) });
    case "counter":
      return t("{price} を返すのがおすすめです", { price: formatPrice(a.price) });
    case "decline":
      return t("今回は断るのがおすすめです");
    case "wait":
      return t("今はまだ動かなくて大丈夫です");
  }
}

const errorText: Record<number, string> = {
  409: "売れた商品は交渉できません。",
  429: "短時間に相談しすぎです。少し待ってから再度お試しください。",
};

/**
 * DM の値下げ交渉の相談。押すと AI が相場と会話から次の一手を提案する。
 * 下書きは入力欄に入れるだけで、送るか・価格を変えるかは本人が決める。
 */
export function Negotiation({ convId, item, isSeller, onDraft }: { convId: string; item: Item; isSeller: boolean; onDraft: (text: string) => void }) {
  const qc = useQueryClient();
  const [changed, setChanged] = useState<number | null>(null);
  const ask = useMutation({ mutationFn: () => api.negotiation(convId), onSuccess: () => setChanged(null) });
  const reprice = useMutation({
    mutationFn: (price: number) =>
      api.updateItem(item.id, {
        categoryId: item.categoryId, title: item.title, description: item.description, price,
        condition: item.condition as never, images: item.images, thumbnail: item.thumbnail ?? "",
        shippingPayer: item.shippingPayer ?? "seller", shippingMethod: item.shippingMethod ?? "undecided",
      }),
    onSuccess: (it) => {
      qc.setQueryData(["item", it.id], it);
      void qc.invalidateQueries({ queryKey: ["items"] });
      setChanged(it.price);
    },
  });
  if (item.status !== "on_sale") return null;
  const a = ask.data;
  const m = a?.market;

  return (
    <section className="nego" aria-label={t("値下げ交渉の相談")}>
      <button type="button" className="btn btn-ai" disabled={ask.isPending} onClick={() => ask.mutate()}>
        {ask.isPending ? t("相場と会話から考えています…") : a ? t("もう一度相談する") : t("AI に値下げ交渉を相談")}
      </button>
      {!a && !ask.isPending && !ask.isError && (
        <span className="muted"> {isSeller ? t("ほかのサイトの相場と、ここまでの会話から返し方を提案します") : t("ほかのサイトの相場と、ここまでの会話から頼み方を提案します")}</span>
      )}
      {ask.isError && (
        <p className="err-inline" role="alert">
          {(ask.error instanceof ApiError && errorText[ask.error.status] && t(errorText[ask.error.status]!)) || t("相談できませんでした。時間をおいて再度お試しください。")}
        </p>
      )}
      {a && (
        <div className="tx-terms nego-card" role="status" style={{ display: "block", marginTop: 8 }}>
          <strong>{headline(a)}</strong>
          {a.reason && <p className="muted" style={{ margin: "4px 0" }}>{a.reason}</p>}
          {m && m.price > 0 && (
            <p className="muted" style={{ margin: "4px 0" }}>
              {t("ほかのサイトの中古の相場")}:{" "}
              {m.low > 0 ? `${formatPrice(m.low)}〜${formatPrice(m.high)}` : t("およそ {price}", { price: formatPrice(m.price) })}
              {a.offer > 0 && `・${t("相手の希望 {price}", { price: formatPrice(a.offer) })}`}・{t("出品価格 {price}", { price: formatPrice(item.price) })}
            </p>
          )}
          {a.message && (
            <>
              <p style={{ margin: "8px 0 4px", whiteSpace: "pre-wrap" }}>“{a.message}”</p>
              <button type="button" className="btn btn-sub" onClick={() => onDraft(a.message)}>
                {t("この文を入力欄に入れる")}
              </button>
            </>
          )}
          {isSeller && (a.action === "accept" || a.action === "counter") && a.price < item.price && (
            <p style={{ margin: "8px 0 0" }}>
              {changed !== null ? (
                <span role="status">{t("価格を {price} に変更しました。", { price: formatPrice(changed) })}</span>
              ) : (
                <button type="button" className="btn btn-sub" disabled={reprice.isPending} onClick={() => reprice.mutate(a.price)}>
                  {t("出品価格を {price} に変更する", { price: formatPrice(a.price) })}
                </button>
              )}
              {reprice.isError && <span className="err-inline"> {t("変更できませんでした。")}</span>}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
