import { useEffect, useRef, useState, type FormEvent } from "react";
import { createLazyRoute, Link, Navigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api, ApiError, type PaymentMethod, type ShippingAddress, type Transaction } from "../lib/api";
import { itemPlaceholder, itemQuery, queryClient } from "../lib/queries";
import { useMe } from "../lib/useAuth";
import { formatPrice, itemTitle, safeImageUrl } from "../lib/format";
import { methodLabel, payerLabel, PAYMENTS, PREFECTURES } from "../lib/labels";
import { addressErrors, type AddressErrors } from "../lib/address";
import { SimilarItems } from "../components/SimilarItems";
import { blockedMessage } from "../components/Block";
import { t } from "../lib/i18n";

export const Route = createLazyRoute("/items/$id/purchase")({ component: PurchasePage });

const LAST_KEY = "lastPayment"; // 前回の支払方法（この端末の中だけ。住所は端末に残さず、サーバーの前回の取引から入れる）
const EMPTY: ShippingAddress = { name: "", postalCode: "", prefecture: "", address: "" };

function loadLastPayment(): PaymentMethod | "" {
  try {
    const v = localStorage.getItem(LAST_KEY) ?? "";
    return PAYMENTS.some((p) => p.value === v) ? (v as PaymentMethod) : "";
  } catch {
    return "";
  }
}

/** 購入の確認画面。支払方法と配送先を入れてから確定する（一般的なフリマアプリと同じ流れ）。 */
function PurchasePage() {
  const { id } = Route.useParams();
  const { auth, me } = useMe();
  const q = useQuery({ ...itemQuery(id), placeholderData: () => itemPlaceholder(id) });
  const last = useQuery({ queryKey: ["myAddress"], queryFn: ({ signal }) => api.myAddress(signal), enabled: !!me.data, staleTime: 60_000 });
  const [payment, setPayment] = useState<PaymentMethod | "">(loadLastPayment);
  const [addr, setAddr] = useState<ShippingAddress>(EMPTY);
  const [edited, setEdited] = useState(false);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 購入が済んだら、この画面のまま「完了」を見せる（発送・受け取りは取引画面の話なので、ここでは扱わない）
  const [done, setDone] = useState<Transaction | null>(null);

  // 前回の配送先が届いたら、まだ何も入力していなければ入れておく
  useEffect(() => {
    if (last.data && !edited) setAddr(last.data);
  }, [last.data, edited]);

  const buy = useMutation({
    // 画面に出している価格も送る。開いた後に値上げされていたら、サーバーが 409 price_changed で止める
    mutationFn: () => api.purchase(id, { paymentMethod: payment as PaymentMethod, shippingAddress: addr, expectedPrice: q.data?.price }),
    onSuccess: (tx) => {
      try {
        localStorage.setItem(LAST_KEY, payment);
      } catch {
        /* 保存できなくても購入はできている */
      }
      for (const k of ["item", "items", "transactions", "badges", "myItems", "myAddress"]) void queryClient.invalidateQueries({ queryKey: [k] });
      setDone(tx);
      window.scrollTo(0, 0);
    },
    onError: (e) => {
      const msg: Record<number, string> = {
        400: t("支払方法と配送先を確かめてください。"),
        403: t("自分の商品は購入できません。"),
        409: t("この商品はすでに売れました。"),
      };
      if (e instanceof ApiError && e.code === "blocked") return setError(blockedMessage());
      if (e instanceof ApiError && e.code === "price_changed") {
        void queryClient.invalidateQueries({ queryKey: ["item", id] }); // 新しい価格を出し直す
        return setError(t("価格が変わりました。新しい価格を確かめてから、もう一度購入してください。"));
      }
      if (e instanceof ApiError && e.code === "auction_ended") return setError(t("このオークションは終了しました。"));
      if (e instanceof ApiError && e.status === 403 && q.data?.auction) return setError(t("落札した人だけが購入できます。"));
      if (e instanceof ApiError && e.status === 409 && q.data?.auction && !q.data.auction.ended)
        return setError(t("オークションの終了後に、落札した人だけが購入できます。"));
      setError((e instanceof ApiError && msg[e.status]) || t("購入できませんでした。時間をおいて再度お試しください。"));
    },
  });

  if (done) return <PurchaseDone id={id} title={q.data ? itemTitle(q.data) : t("商品")} price={done.price} />;
  if (auth.status === "out" || (auth.status === "in" && me.data === null)) {
    return <Navigate to="/login" search={{ next: `/items/${id}/purchase` }} replace />;
  }
  if (q.isError) return <p className="err">{t("商品が見つかりません。")}</p>;
  if (!q.data || !me.data) return <div className="skel" aria-busy="true" aria-label={t("読み込み中")} />;
  const it = q.data;
  if (it.sellerId && it.sellerId === me.data.id) return <p className="err">{t("自分の商品は購入できません。")}</p>;
  const a = it.auction;
  // オークションは、終了後に落札者だけが落札額で買える
  if (a && !(a.ended && a.topBidderId === me.data.id)) {
    return (
      <p className="err">
        {t("オークションの終了後に、落札した人だけが購入できます。")} <Link to="/items/$id" params={{ id }}>{t("商品に戻る")}</Link>
      </p>
    );
  }
  const onSale = it.status === "on_sale";
  const img = safeImageUrl(it.thumbnail ?? it.images?.[0] ?? "");
  const errs: AddressErrors = addressErrors(addr);
  const paymentError = payment ? null : t("支払方法を選んでください");
  const anonymous = it.shippingMethod === "anonymous";
  const set = (k: keyof ShippingAddress) => (e: { target: { value: string } }) => {
    setEdited(true);
    setAddr((a) => ({ ...a, [k]: e.target.value }));
  };
  const show = (k: keyof AddressErrors) => touched && errs[k] && <span className="err-inline">{errs[k]}</span>;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (Object.keys(errs).length === 0 && !paymentError && onSale && !buy.isPending) buy.mutate();
  };

  return (
    <form className="form purchase" onSubmit={submit} noValidate>
      <h1>{t("購入の確認")}</h1>
      <Link to="/items/$id" params={{ id }} className="tx-item">
        <span className="conv-thumb">{img && <img src={img} alt="" width={56} height={56} decoding="async" />}</span>
        <span>
          <strong>{itemTitle(it)}</strong>
          <br />
          <span className="price">{formatPrice(it.price)}</span> <span className="muted">{t(payerLabel[it.shippingPayer ?? "seller"] ?? "")}</span>
        </span>
      </Link>

      <dl className="tx-terms">
        <dt>{t("配送の方法")}</dt>
        <dd>{t(methodLabel[it.shippingMethod ?? "undecided"] ?? "")}</dd>
        {it.shippingPayer === "buyer" && (
          <>
            <dt>{t("送料")}</dt>
            <dd>{t("受け取りのときに配送業者へ支払います（着払い）")}</dd>
          </>
        )}
      </dl>

      <fieldset>
        <legend>{t("支払方法")}</legend>
        {PAYMENTS.map((p) => (
          <label key={p.value} className={`choice${payment === p.value ? " on" : ""}`}>
            <input type="radio" name="payment" value={p.value} checked={payment === p.value} onChange={() => setPayment(p.value)} />
            <span>
              {t(p.label)}
              <br />
              <span className="muted">{t(p.note)}</span>
            </span>
          </label>
        ))}
        {touched && paymentError && <span className="err-inline">{paymentError}</span>}
      </fieldset>

      <fieldset>
        <legend>{t("配送先")}</legend>
        <span className="muted">
          {anonymous ? t("匿名配送なので、出品者には氏名・住所は表示されません。") : t("氏名・住所は、発送のために出品者にだけ表示されます。")}
          {last.data && !edited && t(" 前回の配送先を入れています。")}
        </span>
        <label htmlFor="ship-name">{t("お名前")}</label>
        <input id="ship-name" autoComplete="name" value={addr.name} maxLength={50} placeholder={t("例: 山田 太郎")} onChange={set("name")} />
        {show("name")}
        <div className="row2">
          <div>
            <label htmlFor="ship-postal">{t("郵便番号")}</label>
            <input
              id="ship-postal"
              autoComplete="postal-code"
              inputMode="numeric"
              value={addr.postalCode}
              maxLength={8}
              placeholder={t("例: 123-4567")}
              onChange={set("postalCode")}
            />
            {show("postalCode")}
          </div>
          <div>
            <label htmlFor="ship-pref">{t("都道府県")}</label>
            <select id="ship-pref" autoComplete="address-level1" value={addr.prefecture} onChange={set("prefecture")}>
              <option value="">{t("選んでください")}</option>
              {PREFECTURES.map((p) => (
                <option key={p} value={p}>
                  {t(p)}
                </option>
              ))}
            </select>
            {show("prefecture")}
          </div>
        </div>
        <label htmlFor="ship-address">{t("市区町村・番地・建物名")}</label>
        <input
          id="ship-address"
          autoComplete="street-address"
          value={addr.address}
          maxLength={150}
          placeholder={t("例: 千代田区千代田1-1 〇〇マンション101")}
          onChange={set("address")}
        />
        {show("address")}
      </fieldset>

      <p className="muted">{t("このアプリはデモのため、実際の支払いは行われません（選んだ支払方法を記録するだけです）。")}</p>
      <button className="btn" disabled={!onSale || buy.isPending}>
        {!onSale ? t("売り切れました") : buy.isPending ? t("処理中…") : t("{price} で購入する", { price: formatPrice(it.price) })}
      </button>
      {error && (
        <p role="alert" className="err">
          {error}
        </p>
      )}
    </form>
  );
}

// 完了の画面だけで使う見た目（初回の HTML に入れないよう、ここに置く）
const doneMark = {
  width: 64, height: 64, margin: "0 auto 12px", borderRadius: "50%",
  background: "#16a34a", color: "#fff", fontSize: 36, lineHeight: "64px",
} as const;

/** 購入の完了。ここで購入の流れは終わりで、ほかの画面に移ってよいことをはっきり示す。 */
function PurchaseDone({ id, title, price }: { id: string; title: string; price: number }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []); // 読み上げでも完了がすぐ分かるように
  return (
    <section role="status" aria-live="polite" style={{ textAlign: "center", padding: "32px 0" }}>
      <div aria-hidden="true" style={doneMark}>
        ✓
      </div>
      <h1 ref={heading} tabIndex={-1} style={{ outline: "none" }}>
        {t("購入が完了しました")}
      </h1>
      <p>
        {t("「{title}」を {price} で購入しました。", { title, price: formatPrice(price) })}
        <br />
        {t("手続きはこれで終わりです。この画面を離れても大丈夫です。")}
      </p>
      <p className="muted">{t("発送されるとお知らせが届きます。取引の状況はマイページの購入履歴で確認できます。")}</p>
      <div style={{ display: "flex", flexDirection: "column", gap: 12, maxWidth: 320, margin: "24px auto 0" }}>
        <Link to="/login" className="btn">
          {t("マイページ（購入履歴）へ")}
        </Link>
        <Link to="/" className="btn btn-sub">
          {t("さがすに戻る")}
        </Link>
      </div>
      {/* 買った直後は関心がはっきりしているので、似た商品を見せる（タグ・カテゴリ・価格・MerRec のモデル） */}
      <SimilarItems itemId={id} title={t("「{title}」を買った人へのおすすめ", { title })} />
    </section>
  );
}
