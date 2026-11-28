// Firebase Auth の初期化。auth.ts から動的 import されるだけで、初回表示の JS には含まれない。
import { type FirebaseApp } from "@firebase/app";
import { app as firebaseApp } from "./firebase-app";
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

export const app: FirebaseApp = firebaseApp;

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
