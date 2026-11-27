/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Vercel の本番・プレビューで Firebase の設定を入れ忘れると、本番で使えない開発用ログインのまま公開されてしまう。
// その場合はビルドを止めて気づけるようにする。
if (process.env.VERCEL && !process.env.VITE_FIREBASE_API_KEY) {
  throw new Error("VITE_FIREBASE_API_KEY が未設定です（Vercel の Environment Variables を確認）");
}

export default defineConfig({
  plugins: [react()],
  build: {
    target: "es2022",
    // ソースマップは本番に出さない（コードの中身を配らない）
    sourcemap: false,
    // 小さな画像やフォントを JS に埋め込まない（キャッシュが効かなくなるため）
    assetsInlineLimit: 0,
    // 初回に読む JS の量を scripts/size.mjs で正確に数えるため
    manifest: true,
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
