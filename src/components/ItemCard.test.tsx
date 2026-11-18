import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { ItemCard } from "./ItemCard";
import type { ItemSummary } from "../lib/api";

const base: ItemSummary = {
  id: "01JD0000000000000000000001", title: "線形代数入門", price: 1800, status: "on_sale",
  thumbnail: "https://firebasestorage.googleapis.com/a.webp", likeCount: 0, createdAt: "2026-11-18T00:00:00Z",
};

async function renderCard(item: ItemSummary, priority = false) {
  const root = createRootRoute({ component: () => <ItemCard item={item} priority={priority} /> });
  const router = createRouter({ routeTree: root, history: createMemoryHistory() });
  const r = render(<RouterProvider router={router} />);
  await router.load();
  return r;
}

afterEach(cleanup);

describe("ItemCard", () => {
  it("タイトルと価格を表示し、詳細へリンクする", async () => {
    const { findByText, container } = await renderCard(base);
    expect(await findByText("線形代数入門")).toBeTruthy();
    expect(container.querySelector("a")?.getAttribute("href")).toBe(`/items/${base.id}`);
  });

  it("売れた商品には文字で SOLD を出す（色だけに頼らない）", async () => {
    const { findByText } = await renderCard({ ...base, status: "sold" });
    expect(await findByText("SOLD")).toBeTruthy();
  });

  it("最初の数枚以外は遅延読み込み", async () => {
    const lazy = await renderCard(base, false);
    expect(lazy.container.querySelector("img")?.getAttribute("loading")).toBe("lazy");
    lazy.unmount();
    const eager = await renderCard(base, true);
    expect(eager.container.querySelector("img")?.getAttribute("loading")).toBe("eager");
  });

  it("危険な URL の画像は描画しない", async () => {
    const { container, findByText } = await renderCard({ ...base, thumbnail: "javascript:alert(1)" });
    await findByText("線形代数入門");
    expect(container.querySelector("img")).toBeNull();
  });
});
