import { afterEach, describe, expect, it, vi } from "vitest";
import { apiRoute, flush, localSamples, record } from "./perf";

afterEach(() => vi.unstubAllGlobals());

describe("perf", () => {
  it("API の URL の ID は $id に置き換えて送る（ID そのものは送らない）", () => {
    expect(apiRoute("/api/v1/items/01JD0000000000000000000001/purchase")).toBe("/api/v1/items/$id/purchase");
    expect(apiRoute("/api/v1/categories")).toBe("/api/v1/categories");
  });

  it("まとめて sendBeacon で送る。text/plain にして CORS の事前確認を起こさない", async () => {
    const beacon = vi.fn<(url: string, b: Blob) => boolean>(() => true);
    vi.stubGlobal("navigator", { sendBeacon: beacon });
    record("nav", 12.4, "/items/$id");
    record("ai_qa", 800, "/items/$id");
    record("nav", Number.NaN); // 壊れた値は記録しない
    flush();
    expect(beacon).toHaveBeenCalledTimes(1);
    const [url, blob] = beacon.mock.calls[0]!;
    expect(url).toMatch(/\/api\/v1\/perf$/);
    expect(blob.type).toBe("text/plain");
    expect(JSON.parse(await blob.text())).toEqual({
      events: [{ name: "nav", ms: 12, path: "/items/$id" }, { name: "ai_qa", ms: 800, path: "/items/$id" }],
    });
    flush(); // 送るものがなければ送らない
    expect(beacon).toHaveBeenCalledTimes(1);
  });

  it("この端末の記録は上限つき（行き来しても増え続けない）", () => {
    vi.stubGlobal("navigator", { sendBeacon: () => true });
    for (let i = 0; i < 500; i++) record("nav", i, "/");
    expect(localSamples().length).toBe(200);
    expect(localSamples().at(-1)?.ms).toBe(499);
  });
});
