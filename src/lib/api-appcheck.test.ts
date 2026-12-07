import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./appcheck", () => ({ appCheckToken: vi.fn(async () => "ac-token") }));

import { request } from "./api";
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
});
