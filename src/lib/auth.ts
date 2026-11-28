// ログイン状態の管理。
//
// 2つのモードがある:
// - Firebase モード（VITE_FIREBASE_API_KEY があるとき。本番・プレビュー）: Google ログイン
// - 開発モード（無いとき。手元とCIの往復テスト）: バックエンドのメモリモードが受け付ける "dev:<uid>" トークン
//
// 速さのための工夫: Firebase の SDK（約60KB）は初回表示の JS に含めない。
// - 前回ログインしていた人（localStorage の目印あり）だけ、起動直後に読み込みを始める
// - それ以外の人は、ログイン画面を開いたときに初めて読み込む
// 未ログインの人が商品一覧を見るだけなら、Firebase は一度も読み込まれない。
import { setTokenProvider } from "./api";

export type AuthState =
  | { status: "loading" } // 前回ログインしていて、Firebase の復元を待っている
  | { status: "out" }
  | { status: "in"; uid: string; email?: string };

type Listener = (s: AuthState) => void;

const HINT_KEY = "signedIn"; // 値そのものは秘密ではない（トークンは Firebase が IndexedDB に持つ）
export const firebaseEnabled = Boolean(import.meta.env.VITE_FIREBASE_API_KEY);

let state: AuthState = { status: "out" };
const listeners = new Set<Listener>();

function emit(next: AuthState) {
  state = next;
  listeners.forEach((l) => l(next));
}

function storage(kind: "local" | "session"): Storage | null {
  try {
    return kind === "local" ? localStorage : sessionStorage;
  } catch {
    return null; // プライベートモード等
  }
}

export function getAuthState(): AuthState {
  return state;
}

/** 戻り値の関数で購読を解除する（解除しないとリスナーが溜まる）。 */
export function onAuthChange(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

// ---- Firebase モード ----

type FirebaseModule = typeof import("./firebase");
let fbPromise: Promise<FirebaseModule> | null = null;
let fbLoaded: FirebaseModule | null = null;

/** Firebase SDK を読み込む（2回目以降は同じ Promise を返す）。 */
export function loadFirebase(): Promise<FirebaseModule> {
  if (!fbPromise) {
    fbPromise = import("./firebase").then(async (fb) => {
      fb.watchUser((u) => {
        const ls = storage("local");
        if (u) {
          ls?.setItem(HINT_KEY, "1");
          // ログインした人は書き込む可能性が高いので、空き時間に App Check を準備しておく
          void import("./appcheck").then((m) => m.warmAppCheck());
          emit({ status: "in", uid: u.uid, email: u.email ?? undefined });
        } else {
          ls?.removeItem(HINT_KEY);
          emit({ status: "out" });
        }
      });
      await fb.ready();
      fbLoaded = fb;
      return fb;
    });
    // 読み込みに失敗したら次回やり直せるようにする（電波が悪いときなど）
    fbPromise.catch(() => {
      fbPromise = null;
      if (state.status === "loading") emit({ status: "out" });
    });
  }
  return fbPromise;
}

async function firebaseToken(): Promise<string | null> {
  // Firebase をまだ読み込んでおらず、前回ログインもしていない → 未ログインとして即座に通信する
  if (!fbPromise && state.status !== "loading") return null;
  const fb = await loadFirebase();
  return fb.idToken();
}

// ---- 開発モード ----

function devToken(): Promise<string | null> {
  return Promise.resolve(state.status === "in" ? `dev:${state.uid}` : null);
}

export function devLogin(uid: string) {
  storage("session")?.setItem("devUid", uid);
  emit({ status: "in", uid });
}

// ---- 共通 ----

/**
 * Google ログインのポップアップを開く。クリックの処理の中で「待たずに」呼ばないと
 * ブラウザにポップアップをブロックされるので、ログイン画面を開いた時点で loadFirebase() を済ませておく。
 */
export async function loginWithGoogle(): Promise<void> {
  const fb = fbLoaded ?? (await loadFirebase());
  await fb.signInWithGoogle();
}

export async function logout(): Promise<void> {
  if (firebaseEnabled) {
    const fb = await loadFirebase();
    await fb.signOut();
  } else {
    storage("session")?.removeItem("devUid");
    emit({ status: "out" });
  }
}

/** 起動時に1回呼ぶ。 */
export function initAuth() {
  if (firebaseEnabled) {
    setTokenProvider(firebaseToken);
    if (storage("local")?.getItem(HINT_KEY)) {
      emit({ status: "loading" });
      void loadFirebase();
    }
  } else {
    setTokenProvider(devToken);
    const uid = storage("session")?.getItem("devUid");
    if (uid) emit({ status: "in", uid });
  }
}
