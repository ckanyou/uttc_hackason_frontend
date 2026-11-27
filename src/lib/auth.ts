// ログイン状態の管理。
// いまは開発用（バックエンドのメモリモードが受け付ける "dev:<uid>" トークン）だけ実装している。
// Firebase Auth は次の PR で、最初の描画が終わってから動的 import する形で追加する（初回表示を重くしない）。
import { setTokenProvider } from "./api";

type Listener = (uid: string | null) => void;

let currentUid: string | null = readSaved();
const listeners = new Set<Listener>();

function readSaved(): string | null {
  try {
    return sessionStorage.getItem("devUid");
  } catch {
    return null;
  }
}

setTokenProvider(async () => (currentUid ? `dev:${currentUid}` : null));

export function devLogin(uid: string) {
  currentUid = uid;
  try {
    sessionStorage.setItem("devUid", uid);
  } catch {
    /* プライベートモード等では保存しない */
  }
  listeners.forEach((l) => l(uid));
}

export function logout() {
  currentUid = null;
  try {
    sessionStorage.removeItem("devUid");
  } catch {
    /* noop */
  }
  listeners.forEach((l) => l(null));
}

export function getUid() {
  return currentUid;
}

/** 戻り値の関数で購読を解除する（解除しないとリスナーが溜まる）。 */
export function onAuthChange(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
