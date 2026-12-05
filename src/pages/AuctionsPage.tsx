import { useEffect, useState } from "react";
import { createLazyRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useMe } from "../lib/useAuth";
import { getMyIdHint } from "../lib/myid";
import { ItemCard } from "../components/ItemCard";
import { t } from "../lib/i18n";

export const Route = createLazyRoute("/auctions")({ component: AuctionsPage });

/** 開催中のオークション。終わるのが早い順に出し、残り1時間を切ったものは「まもなく終了」にまとめる。 */
function AuctionsPage() {
  const { me } = useMe();
  const exclude = me.data?.id ?? getMyIdHint();
  const q = useQuery({
    queryKey: ["auctions", exclude],
    queryFn: ({ signal }) => {
      const qs = new URLSearchParams({ auction: "1", limit: "60" });
      if (exclude) qs.set("exclude", exclude);
      return api.items(qs.toString(), signal).then((p) => p.items);
    },
    refetchInterval: 30_000, // 入札数・延長を取り直す
  });
  // 残り時間の表示を進める（カードの「残り◯分」）
  const [, setNow] = useState(0);
  useEffect(() => {
    const h = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(h);
  }, []);

  const items = q.data ?? [];
  const soon = items.filter((it) => it.endsAt && Date.parse(it.endsAt) - Date.now() < 3_600_000);
  const later = items.filter((it) => !soon.includes(it));
  return (
    <>
      <div className="mypage-head">
        <h1>{t("開催中のオークション")}</h1>
        <Link to="/sell" search={{ sale: "auction" }} className="btn btn-sub">
          {t("オークションで出品する")}
        </Link>
      </div>
      <p className="muted" style={{ marginTop: 0 }}>
        {t("いちばん高く入札した人が、終了後に落札額で購入できます。終了5分前に入札があると5分延長されます。")}
      </p>
      {q.isPending ? (
        <div className="skel" aria-busy="true" aria-label={t("読み込み中")} />
      ) : q.isError ? (
        <p className="err">{t("商品を読み込めませんでした。時間をおいて再度お試しください。")}</p>
      ) : items.length === 0 ? (
        <p className="muted">{t("いま開催中のオークションはありません。")}</p>
      ) : (
        <>
          {soon.length > 0 && <Section title={t("まもなく終了（残り1時間以内）")} items={soon} />}
          {later.length > 0 && <Section title={soon.length > 0 ? t("そのほかのオークション") : t("終わるのが早い順")} items={later} />}
        </>
      )}
    </>
  );
}

function Section({ title, items }: { title: string; items: Parameters<typeof ItemCard>[0]["item"][] }) {
  return (
    <section>
      <h2 style={{ fontSize: 18 }}>{title}</h2>
      <ul className="grid">
        {items.map((it, i) => (
          <li key={it.id}>
            <ItemCard item={it} priority={i < 4} />
          </li>
        ))}
      </ul>
    </section>
  );
}
