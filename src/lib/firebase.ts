// Firebase Auth の初期化。auth.ts から動的 import されるだけで、初回表示の JS には含まれない。
// 設定値はブラウザに配られる前提の公開情報（守りは承認済みドメインと Storage のルールが担う）。
// ただし API キーの形の文字列はリポジトリに置くと秘密検出に引っかかるので、Vercel の環境変数から入れる。
import { initializeApp, type FirebaseApp } from "@firebase/app";
import {
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut as fbSignOut,
  type User,
} from "@firebase/auth";

const env = import.meta.env;

export const app: FirebaseApp = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY as string,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string,
  projectId: env.VITE_FIREBASE_PROJECT_ID as string,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET as string,
  appId: env.VITE_FIREBASE_APP_ID as string,
});

// getAuth() は使わない。必要な部品（IndexedDB 保存・ポップアップ）だけを指定して、読み込む量を減らす。
const auth = initializeAuth(app, {
  persistence: indexedDBLocalPersistence,
  popupRedirectResolver: browserPopupRedirectResolver,
});
auth.languageCode = "ja";

export function watchUser(cb: (u: User | null) => void): () => void {
  return onAuthStateChanged(auth, cb);
}

/** 保存されていたログイン状態の復元が終わるまで待つ。 */
export function ready(): Promise<void> {
  return auth.authStateReady();
}

/** 有効な ID トークン（期限が近ければ Firebase が自動で更新する）。 */
export async function idToken(): Promise<string | null> {
  return auth.currentUser ? auth.currentUser.getIdToken() : null;
}

export function currentUid(): string | null {
  return auth.currentUser?.uid ?? null;
}

export async function signInWithGoogle(): Promise<void> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  await signInWithPopup(auth, provider);
}

export function signOut(): Promise<void> {
  return fbSignOut(auth);
}
