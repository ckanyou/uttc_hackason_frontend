// 自分のユーザー ID の控え（この端末の localStorage）。ユーザー ID は公開情報で、秘密ではない。
// 「さがす」で自分の出品を除くのに使う。登録情報（/users/me）の取得を待たずに一覧を頼めるので、
// ログインしている人もトップの表示が遅くならない（先読みにもそのまま使える）。
const KEY = "myId";

export function getMyIdHint(): string | undefined {
  try {
    return localStorage.getItem(KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

export function setMyIdHint(id: string | null): void {
  try {
    if (id) localStorage.setItem(KEY, id);
    else localStorage.removeItem(KEY);
  } catch {
    /* 保存できない環境では、除かずに表示するだけ */
  }
}
