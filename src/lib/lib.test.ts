import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, request, setTokenProvider } from "./api";
import { formatPrice, safeImageUrl } from "./format";
import { navigationSamples, percentile, recordNavigation } from "./perf";

afterEach(() => {
  vi.unstubAllGlobals();
  setTokenProvider(async () => null);
});

describe("request", () => {
  it("トークンを Bearer で付け、Cookie は送らない", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    setTokenProvider(async () => "dev:alice");
    await request("/x", { method: "POST", body: { a: 1 } });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer dev:alice");
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe("application/json");
    expect(init.credentials).toBe("omit");
  });

  it("エラー応答を ApiError に変換する", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "invalid", field: "price" }), { status: 400 })));
    await expect(request("/x")).rejects.toMatchObject({ status: 400, code: "invalid", field: "price" });
    await expect(request("/x")).rejects.toBeInstanceOf(ApiError);
  });
});

describe("format", () => {
  it("価格を円で表示", () => {
    expect(formatPrice(1500)).toMatch(/1,500/);
  });
  it("https 以外の画像 URL は使わない", () => {
    expect(safeImageUrl("https://firebasestorage.googleapis.com/a.webp")).toBeDefined();
    expect(safeImageUrl("javascript:alert(1)")).toBeUndefined();
    expect(safeImageUrl("http://example.com/a.png")).toBeUndefined();
    expect(safeImageUrl("not a url")).toBeUndefined();
  });
});

describe("perf", () => {
  it("記録は100件までしか保持しない（行き来しても増えない）", () => {
    for (let i = 0; i < 1000; i++) recordNavigation("/", i);
    expect(navigationSamples().length).toBe(100);
  });
  it("パーセンタイル", () => {
    const v = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(v, 50)).toBe(50);
    expect(percentile(v, 95)).toBe(95);
    expect(percentile([], 95)).toBe(0);
  });
});
