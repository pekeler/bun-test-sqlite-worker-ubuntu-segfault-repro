import { describe, expect, it } from "bun:test";
import { AsyncLocalStorage } from "node:async_hooks";

describe("async_hooks sidecar", () => {
  it("keeps AsyncLocalStorage active during the repro run", async () => {
    const storage = new AsyncLocalStorage();

    await storage.run("bun-repro", async () => {
      expect(storage.getStore()).toBe("bun-repro");
      await Bun.sleep(5);
      expect(storage.getStore()).toBe("bun-repro");
    });
  });
});
