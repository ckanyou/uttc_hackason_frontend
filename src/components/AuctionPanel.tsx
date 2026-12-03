import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api, ApiError, type Item } from "../lib/api";
import { queryClient } from "../lib/queries";
import { formatPrice, remainingLabel } from "../lib/format";
import { dateFmt, t } from "../lib/i18n";

interface Props {
  item: Item;
  meId?: string;
  loggedIn: boolean;
}

/** 1秒ごとに今の時刻を返す（残り時間の表示用）。live でなければ止める */
function useNow(live: boolean) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!live) return;
    const h = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(h);
  }, [live]);
  return now;
}

/** 入札の失敗を画面の言葉にする。競合（ほぼ同時に同じ金額）もここで分かる */
export function bidErrorMessage(e: unknown, min: number): string {
  if (!(e instanceof ApiError)) return t("入札できませんでした。通信状況を確かめてください。");
  if (e.code === "auction_ended") return t("このオークションは終了しました。");
  if (e.status === 403) return t("この商品には入札できません。");
  if (e.status === 409) return t("ほぼ同時に別の入札が入りました。最新の価格で入札し直してください。");
  if (e.status === 400 && e.field === "amount") return t("{price} 以上で入札してください（最高額の人は重ねて入札できません）。", { price: formatPrice(min) });
  if (e.status === 429) return t("操作が多すぎます。少し待ってから試してください。");
  return t("入札できませんでした。");
}

/** オークションの状態・入札フォーム・入札履歴。終了後は落札者にだけ購入への道を出す */
export function AuctionPanel({ item, meId, loggedIn }: Props) {
  const a = item.auction!;
  const now = useNow(!a.ended);
  const ended = a.ended || Date.parse(a.endsAt) <= now;
  const mine = !!meId && item.sellerId === meId;
  const top = !!meId && a.topBidderId === meId;
  const [amount, setAmount] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const bids = useQuery({
    queryKey: ["bids", item.id, a.bidCount],
    queryFn: ({ signal }) => api.listBids(item.id, signal),
    enabled: a.bidCount > 0,
  });
  const bid = useMutation({
    mutationFn: (n: number) => api.placeBid(item.id, n),
    onSuccess: (it) => {
      queryClient.setQueryData(["item", item.id], it);
      void queryClient.invalidateQueries({ queryKey: ["items"] });
      setAmount("");
      setMsg(t("{price} で入札しました。", { price: formatPrice(it.price) }));
    },
    onError: (e) => {
      setMsg(bidErrorMessage(e, a.minNextBid));
      void queryClient.invalidateQueries({ queryKey: ["item", item.id] }); // 最新の価格を取り直す
    },
  });
  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    const n = Number(amount || a.minNextBid);
    if (!Number.isInteger(n) || n < a.minNextBid) {
      setMsg(t("{price} 以上で入札してください（最高額の人は重ねて入札できません）。", { price: formatPrice(a.minNextBid) }));
      return;
    }
    setMsg(null);
    bid.mutate(n);
  };

  return (
    <section className="auction" aria-label={t("オークション")} style={{ border: "1px solid #e5e7eb", borderRadius: 8, padding: 12 }}>
      <p>
        <strong>{a.bidCount > 0 ? t("現在の価格") : t("開始価格")}</strong> {formatPrice(item.price)}{" "}
        <span className="muted">
          {t("入札 {n}件", { n: a.bidCount })}・{ended ? t("終了") : remainingLabel(a.endsAt, now)}
        </span>
      </p>
      {!ended && <p className="muted">{t("終了 {date}（終了5分前に入札があると5分延長）", { date: dateFmt({ dateStyle: "short", timeStyle: "short" }).format(new Date(a.endsAt)) })}</p>}

      {ended ? (
        top && item.status === "on_sale" ? (
          <Link to="/items/$id/purchase" params={{ id: item.id }} className="btn">
            {t("落札しました。購入手続きへ")}
          </Link>
        ) : (
          <p className="muted">
            {a.bidCount === 0 ? t("入札はなく、オークションは終了しました。") : top ? t("落札した商品です。") : t("このオークションは終了しました。")}
          </p>
        )
      ) : mine ? (
        <p className="muted">{t("あなたのオークションです。入札が入ると編集・取り下げはできません。")}</p>
      ) : !loggedIn ? (
        <Link to="/login" search={{ next: `/items/${item.id}` }} className="btn">
          {t("ログインして入札")}
        </Link>
      ) : top ? (
        <p>{t("あなたが最高額で入札しています。")}</p>
      ) : (
        <form onSubmit={submit} className="bid-form">
          <label>
            {t("入札額（{price} 以上）", { price: formatPrice(a.minNextBid) })}{" "}
            <input type="number" inputMode="numeric" min={a.minNextBid} step={1} value={amount} placeholder={String(a.minNextBid)}
              onChange={(e) => setAmount(e.target.value)} style={{ width: 120 }} />
          </label>{" "}
          <button className="btn" disabled={bid.isPending}>
            {bid.isPending ? t("入札しています…") : t("入札する")}
          </button>
        </form>
      )}
      {msg && <p role="status" className="muted">{msg}</p>}

      {a.bidCount > 0 && (
        <details>
          <summary>{t("入札の履歴")}</summary>
          <ol className="bids">
            {(bids.data ?? []).map((b) => (
              <li key={b.id}>
                {formatPrice(b.amount)} <span className="muted">{b.bidder}{b.mine ? t("（あなた）") : ""}・{dateFmt({ timeStyle: "short", dateStyle: "short" }).format(new Date(b.createdAt))}</span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}
