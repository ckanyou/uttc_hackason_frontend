// Firebase のアプリ本体だけ。ログイン（firebase.ts）と App Check（appcheck.ts）が共有する。
// App Check だけが必要なとき（未ログインで AI 検索など）に、ログインの SDK まで読まずに済むよう分けている。
// 設定値はブラウザに配られる前提の公開情報（守りは承認済みドメインと Storage のルールが担う）。
// ただし API キーの形の文字列はリポジトリに置くと秘密検出に引っかかるので、Vercel の環境変数から入れる。
import { initializeApp, type FirebaseApp } from "@firebase/app";

const env = import.meta.env;

export const app: FirebaseApp = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY as string,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string,
  projectId: env.VITE_FIREBASE_PROJECT_ID as string,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET as string,
  appId: env.VITE_FIREBASE_APP_ID as string,
});
