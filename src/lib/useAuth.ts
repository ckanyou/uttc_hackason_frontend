import { useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { getAuthState, onAuthChange, type AuthState } from "./auth";
import { meQuery } from "./queries";
import { getMyIdHint, setMyIdHint } from "./myid";

const subscribe = (cb: () => void) => onAuthChange(cb);

export function useAuth(): AuthState {
  return useSyncExternalStore(subscribe, getAuthState, getAuthState);
}

/** ログイン状態と、登録情報（未登録なら null）。 */
export function useMe() {
  const auth = useAuth();
  const uid = auth.status === "in" ? auth.uid : "";
  const me = useQuery({ ...meQuery(uid), enabled: uid !== "" });
  const id = me.data?.id;
  if (id && getMyIdHint() !== id) setMyIdHint(id); // 「さがす」で自分の出品を除くための控え
  return { auth, me };
}

/** ログイン後の戻り先。外部サイトへ飛ばされないよう、自サイト内のパスだけ許す。 */
export function safeNext(next: unknown): string {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\")
    ? next
    : "/";
}
