import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Item, NegotiationPlan } from "../lib/api";

const plan: NegotiationPlan = {
  role: "seller",
  listPrice: 1000,
  offer: 0,
  reference: 1200,
  appMarket: { basis: "similar", count: 3, soldCount: 1, low: 800, median: 900, high: 1100, samples: [] },
  market: { low: 1300, high: 1800, price: 1500, reason: "", sources: [], sites: [{ name: "メルカリ", min: 1250 }, { name: "ヤフオク", min: 1400 }] },
  options: [
    { kind: "keep", price: 1000, probability: 0.8, message: "この価格でお願いします" },
    { kind: "small", price: 960, probability: 0.85, message: "960円でしたら" },
    { kind: "final", price: 900, probability: 0.9, message: "900円でしたら" },
    { kind: "raise", price: 1200, probability: 0.6, message: "1200円に見直す予定です" },
  ],
  reason: "相場から",
  ai: true,
};

const changePrice = vi.fn<(id: string, price: number, expected: number) => Promise<Item>>(async (_id, price) => ({ ...item, price }));

vi.mock("../lib/api", async (orig) => {
  const mod = await orig<typeof import("../lib/api")>();
  return {
    ...mod,
    api: {
      ...mod.api,
      negotiationPlan: vi.fn(async () => plan),
      negotiationHistory: vi.fn(async () => []),
      changePrice: (id: string, price: number, expected: number) => changePrice(id, price, expected),
    },
  };
});

// jsdom には無い（相談の欄をいちばん下まで送るのに使う）
globalThis.ResizeObserver ??= class {
  observe() {}
  disconnect() {}
  unobserve() {}
} as unknown as typeof ResizeObserver;

const { NegotiationPanel } = await import("./NegotiationPanel");

const item = { id: "item1", price: 1000, status: "on_sale", saleType: "fixed" } as unknown as Item;

function renderPanel(isSeller: boolean) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <NegotiationPanel convId="c1" item={item} isSeller={isSeller} onDraft={() => {}} />
    </QueryClientProvider>,
  );
}

afterEach(cleanup);

describe("NegotiationPanel", () => {
  it("ほかのサイトの最安値を見せ、売り手は値上げの案から出品価格を上げられる", async () => {
    const { findByText, getByText } = renderPanel(true);
    fireEvent.click(getByText("相場と返事の案を見る"));
    expect(await findByText("ほかのサイトの最安値")).toBeTruthy();
    expect(getByText(/メルカリ/)).toBeTruthy();
    fireEvent.click(getByText("出品価格を ￥1,200 に上げる"));
    expect(await findByText("出品価格を ￥1,200 にしました。")).toBeTruthy();
    expect(changePrice).toHaveBeenCalledWith("item1", 1200, 1000);
  });

  it("買い手には価格を変える操作を出さない", async () => {
    const { findByText, getByText, queryByText } = renderPanel(false);
    fireEvent.click(getByText("相場と3つの案を見る"));
    expect(await findByText("ほかのサイトの最安値")).toBeTruthy();
    expect(queryByText(/出品価格を変える/)).toBeNull();
    expect(queryByText(/に上げる/)).toBeNull();
  });
});
