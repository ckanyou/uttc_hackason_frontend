import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, request, setTokenProvider } from "./api";
import { formatPrice, safeImageUrl } from "./format";
import { percentile } from "./perf";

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
  // 記録の上限は perf.test.ts で確かめる
  it("パーセンタイル", () => {
    const v = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(v, 50)).toBe(50);
    expect(percentile(v, 95)).toBe(95);
    expect(percentile([], 95)).toBe(0);
  });
});

describe("事前確認（OPTIONS）を起こさない", () => {
  it("公開の GET にはトークンを付けない", async () => {
    const { api } = await import("./api");
    const fetchMock = vi.fn(async () => new Response('{"categories":[],"items":[]}', { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    setTokenProvider(async () => "dev:alice");
    await api.categories();
    await api.items("");
    for (const call of fetchMock.mock.calls as unknown as [string, RequestInit][]) {
      expect((call[1].headers as Record<string, string>).Authorization).toBeUndefined();
    }
  });

  it("DM の新着確認は URL を変えず、起点をヘッダーで送る", async () => {
    const { api } = await import("./api");
    const fetchMock = vi.fn(async () => new Response('{"messages":[]}', { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    setTokenProvider(async () => "dev:alice");
    await api.messages("C1", "M1");
    await api.messages("C1", "M2");
    const [[u1, i1], [u2, i2]] = fetchMock.mock.calls as unknown as [[string, RequestInit], [string, RequestInit]];
    expect(u1).toBe(u2);
    expect((i1.headers as Record<string, string>)["X-After"]).toBe("M1");
    expect((i2.headers as Record<string, string>)["X-After"]).toBe("M2");
    expect((i1.headers as Record<string, string>).Authorization).toBe("Bearer dev:alice");
  });
});

describe("画像の CDN", async () => {
  const { viaCdn, fromCdn, CDN_BUCKET } = await import("./format");
  const orig = `https://firebasestorage.googleapis.com/v0/b/${CDN_BUCKET}/o/items%2Fu1%2Fa.webp?alt=media&token=t`;
  it("自分のバケットの画像だけ /img/ にし、元に戻せる", () => {
    const cdn = viaCdn(orig, true);
    expect(cdn).toBe("/img/items%2Fu1%2Fa.webp?alt=media&token=t");
    expect(fromCdn("https://app.test" + cdn, "https://app.test")).toBe(orig);
    expect(viaCdn("https://firebasestorage.googleapis.com/v0/b/other-bucket/o/x", true)).toContain("other-bucket"); // ほかのバケットは中継しない
    expect(viaCdn(orig, false)).toBe(orig);
    expect(fromCdn("https://example.com/a.webp", "https://app.test")).toBeUndefined();
  });
});
