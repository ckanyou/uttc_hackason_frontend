import { describe, expect, it } from "vitest";
import { appCheckEnabled, appCheckToken } from "./appcheck";

describe("appcheck", () => {
  it("サイトキーがなければ何もしない（SDK も reCAPTCHA も読まない）", async () => {
    expect(appCheckEnabled).toBe(false);
    expect(await appCheckToken()).toBeNull();
  });
});
