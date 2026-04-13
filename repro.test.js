import { Database } from "bun:sqlite";
import { describe, it } from "bun:test";
import { triggerRace } from "./repro_shared.js";

function parseIntegerEnv(name, fallback, minimum = 0) {
  const raw = process.env[name];
  if (!raw) {
    return fallback;
  }

  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < minimum) {
    throw new Error(`Expected ${name} to be an integer >= ${minimum}, got ${raw}`);
  }

  return value;
}

describe("worker sqlite queue close repro", () => {
  it("queues sqlite writes and fire-and-forgets worker close", async () => {
    if (process.env.REPRO_PREWARM_SQLITE === "1") {
      const db = new Database(":memory:");
      db.close();
    }

    await triggerRace({
      iterations: parseIntegerEnv("REPRO_ITERATIONS", 3, 1),
      parallelWorkers: parseIntegerEnv("REPRO_PARALLEL_WORKERS", 2, 1),
      writes: parseIntegerEnv("REPRO_WRITES", 256, 1),
      closeTimeoutMs: parseIntegerEnv("REPRO_CLOSE_TIMEOUT_MS", 10, 0),
    });
  });
});
