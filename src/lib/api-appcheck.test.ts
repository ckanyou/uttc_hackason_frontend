import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./appcheck", () => ({ appCheckToken: vi.fn(async () => "ac-token") }));

import { request } from "./api";
import { _setForTest } from "./i18n";
import { appCheckToken } from "./appcheck";

describe("App Check のトークンを付けるのは書き込みだけ", () => {
  afterEach(() => vi.unstubAllGlobals());

  const headersOf = async (method: string) => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await request("/api/v1/x", { method, body: method === "GET" ? undefined : {} });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    return init.headers as Record<string, string>;
  };

  it("GET には付けない（初回表示で reCAPTCHA を読まない）", async () => {
    vi.mocked(appCheckToken).mockClear();
    expect((await headersOf("GET"))["X-Firebase-AppCheck"]).toBeUndefined();
    expect(appCheckToken).not.toHaveBeenCalled();
  });

  it("POST・PATCH・DELETE には付ける", async () => {
    for (const m of ["POST", "PATCH", "DELETE"]) {
      expect((await headersOf(m))["X-Firebase-AppCheck"]).toBe("ac-token");
    }
  });

  it("書き込みには画面の言語を付ける（日本語の画面でブラウザが英語でも、AI の答えを日本語に）", async () => {
    expect((await headersOf("POST"))["Accept-Language"]).toBe("ja");
    expect((await headersOf("GET"))["Accept-Language"]).toBeUndefined();
  });

  it("英語の画面では、読み取りに lang=en を付けて商品名・説明の訳をもらう（書き込みには付けない）", async () => {
    const urlOf = async (path: string, method = "GET") => {
      const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
      vi.stubGlobal("fetch", fetchMock);
      await request(path, { method, body: method === "GET" ? undefined : {} });
      return (fetchMock.mock.calls[0] as unknown as [string])[0];
    };
    _setForTest("en", {});
    try {
      expect(await urlOf("/api/v1/items")).toMatch(/\/api\/v1\/items\?lang=en$/);
      expect(await urlOf("/api/v1/items?q=a")).toMatch(/\?q=a&lang=en$/);
      expect(await urlOf("/api/v1/items", "POST")).not.toContain("lang=");
    } finally {
      _setForTest("ja", null);
    }
    expect(await urlOf("/api/v1/items")).not.toContain("lang=");
  });
});
