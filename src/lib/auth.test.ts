import { beforeEach, describe, expect, it, vi } from "vitest";

// 開発モード（VITE_FIREBASE_API_KEY なし）の振る舞い
describe("auth（開発モード）", () => {
  beforeEach(() => {
    vi.resetModules();
    sessionStorage.clear();
    localStorage.clear();
  });

  it("未ログインならトークンを付けない", async () => {
    const auth = await import("./auth");
    const api = await import("./api");
    const fetchMock = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    auth.initAuth();
    await api.request("/x");
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
    expect(auth.getAuthState()).toEqual({ status: "out" });
  });

  it("ログインで状態が変わり、購読者に通知され、解除すれば通知されない", async () => {
    const auth = await import("./auth");
    auth.initAuth();
    const seen: string[] = [];
    const off = auth.onAuthChange((s) => seen.push(s.status));
    auth.devLogin("alice");
    expect(auth.getAuthState()).toEqual({ status: "in", uid: "alice" });
    off();
    await auth.logout();
    expect(seen).toEqual(["in"]);
    expect(auth.getAuthState()).toEqual({ status: "out" });
  });

  it("再読み込みしてもログインが続く（sessionStorage）", async () => {
    sessionStorage.setItem("devUid", "bob");
    const auth = await import("./auth");
    auth.initAuth();
    expect(auth.getAuthState()).toEqual({ status: "in", uid: "bob" });
  });

  it("Firebase の SDK は読み込まない", async () => {
    const auth = await import("./auth");
    expect(auth.firebaseEnabled).toBe(false);
  });
});
