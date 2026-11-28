import { useState, type FormEvent } from "react";
import { createLazyRoute, Link, Navigate, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api, ApiError, type PaymentMethod } from "../lib/api";
import { itemPlaceholder, itemQuery, queryClient } from "../lib/queries";
import { useMe } from "../lib/useAuth";
import { formatPrice, safeImageUrl } from "../lib/format";
import { PAYMENTS, PLACE_SUGGESTIONS } from "../lib/labels";

export const Route = createLazyRoute("/items/$id/purchase")({ component: PurchasePage });

const LAST_KEY = "lastPurchase"; // 前回の選択（次の購入で最初から選んでおく。この端末の中だけ）
const MAX_PLACE = 100;

function loadLast(): { paymentMethod?: PaymentMethod; deliveryPlace?: string } {
  try {
    return JSON.parse(localStorage.getItem(LAST_KEY) ?? "{}") as { paymentMethod?: PaymentMethod; deliveryPlace?: string };
  } catch {
    return {};
  }
}

/** 購入の確認画面。支払方法と受け取り場所を選んでから確定する。 */
function PurchasePage() {
  const { id } = Route.useParams();
  const { auth, me } = useMe();
  const navigate = useNavigate();
  const q = useQuery({ ...itemQuery(id), placeholderData: () => itemPlaceholder(id) });
  const [last] = useState(loadLast);
  const [payment, setPayment] = useState<PaymentMethod | "">(last.paymentMethod ?? "");
  const [place, setPlace] = useState(last.deliveryPlace ?? "");
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const buy = useMutation({
    mutationFn: () => api.purchase(id, { paymentMethod: payment as PaymentMethod, deliveryPlace: place.trim() }),
    onSuccess: (tx) => {
      try {
        localStorage.setItem(LAST_KEY, JSON.stringify({ paymentMethod: payment, deliveryPlace: place.trim() }));
      } catch {
        /* 保存できなくても購入はできている */
      }
      for (const k of ["item", "items", "transactions", "badges", "myItems"]) void queryClient.invalidateQueries({ queryKey: [k] });
      void navigate({ to: "/transactions/$id", params: { id: tx.id }, replace: true });
    },
    onError: (e) => {
      const msg: Record<number, string> = {
        400: "支払方法と受け取り場所を確かめてください。",
        403: "自分の商品は購入できません。",
        409: "この商品はすでに売れました。",
      };
      setError((e instanceof ApiError && msg[e.status]) || "購入できませんでした。時間をおいて再度お試しください。");
    },
  });

  if (auth.status === "out" || (auth.status === "in" && me.data === null)) {
    return <Navigate to="/login" search={{ next: `/items/${id}/purchase` }} replace />;
  }
  if (q.isError) return <p className="err">商品が見つかりません。</p>;
  if (!q.data || !me.data) return <div className="skel" aria-busy="true" aria-label="読み込み中" />;
  const it = q.data;
  if (it.sellerId && it.sellerId === me.data.id) return <p className="err">自分の商品は購入できません。</p>;
  const onSale = it.status === "on_sale";
  const img = safeImageUrl(it.thumbnail ?? it.images?.[0] ?? "");
  const placeError = !place.trim() ? "受け取り場所を入力してください" : place.trim().length > MAX_PLACE ? "100文字以内で入力してください" : null;
  const paymentError = payment ? null : "支払方法を選んでください";

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!placeError && !paymentError && onSale && !buy.isPending) buy.mutate();
  };

  return (
    <form className="form purchase" onSubmit={submit} noValidate>
      <h1>購入の確認</h1>
      <Link to="/items/$id" params={{ id }} className="tx-item">
        <span className="conv-thumb">{img && <img src={img} alt="" width={56} height={56} decoding="async" />}</span>
        <span>
          <strong>{it.title}</strong>
          <br />
          <span className="price">{formatPrice(it.price)}</span>
        </span>
      </Link>

      <fieldset>
        <legend>支払方法</legend>
        {PAYMENTS.map((p) => (
          <label key={p.value} className={`choice${payment === p.value ? " on" : ""}`}>
            <input type="radio" name="payment" value={p.value} checked={payment === p.value} onChange={() => setPayment(p.value)} />
            <span>
              {p.label}
              <br />
              <span className="muted">{p.note}</span>
            </span>
          </label>
        ))}
        {touched && paymentError && <span className="err-inline">{paymentError}</span>}
      </fieldset>

      <label htmlFor="place">受け取り場所</label>
      <div className="chips" role="group" aria-label="受け取り場所の候補">
        {PLACE_SUGGESTIONS.map((s) => (
          <button key={s} type="button" className="chip" aria-pressed={place === s} onClick={() => setPlace(s)}>
            {s}
          </button>
        ))}
      </div>
      <input id="place" value={place} maxLength={MAX_PLACE} placeholder="例: 駒場キャンパス 正門前（日時はメッセージで相談）" onChange={(e) => setPlace(e.target.value)} />
      <span className="muted">学内の人目のある場所がおすすめです。自宅の住所は書かないでください。</span>
      {touched && placeError && <span className="err-inline">{placeError}</span>}

      <p className="muted">
        このアプリでは支払いをしません。受け渡しのときに、選んだ方法で出品者に {formatPrice(it.price)} を支払ってください。
      </p>
      <button className="btn" disabled={!onSale || buy.isPending}>
        {!onSale ? "売り切れました" : buy.isPending ? "処理中…" : `${formatPrice(it.price)} で購入を確定する`}
      </button>
      {error && (
        <p role="alert" className="err">
          {error}
        </p>
      )}
    </form>
  );
}
