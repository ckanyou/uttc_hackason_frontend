/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    target: "es2022",
    // ソースマップは本番に出さない（コードの中身を配らない）
    sourcemap: false,
    // 小さな画像やフォントを JS に埋め込まない（キャッシュが効かなくなるため）
    assetsInlineLimit: 0,
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
