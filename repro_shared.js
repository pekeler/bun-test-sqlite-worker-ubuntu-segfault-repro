import { AsyncLocalStorage } from "node:async_hooks";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const hookStorage = new AsyncLocalStorage();
const workerScriptUrl = new URL("./repro_worker.js", import.meta.url);

function asError(event) {
  if (event instanceof ErrorEvent) {
    return event.error ?? new Error(event.message);
  }

  return new Error("worker error");
}

function createRunMessage(sql, values = []) {
  const payload = {
    type: "run",
    sql,
    valuesLength: values.length,
  };

  for (let i = 0; i < values.length; i += 1) {
    payload[`values${i}`] = values[i];
  }

  return payload;
}

function awaitWorkerCloseWithTimeout(worker, closePromise, closeTimeoutMs, onTimeout) {
  let timeoutId = null;

  const timedClose = Promise.race([
    closePromise,
    new Promise((resolve) => {
      timeoutId = setTimeout(() => {
        onTimeout();
        resolve("timeout");
      }, closeTimeoutMs);
    }),
  ]);

  return timedClose.finally(() => {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
    worker.terminate();
  });
}

async function queueWritesAndStartClose(dbPath, label, iteration, writes, closeTimeoutMs) {
  const worker = new Worker(workerScriptUrl, { type: "module" });

  let readyResolve = null;
  let readyReject = null;
  const readyPromise = new Promise((resolve, reject) => {
    readyResolve = resolve;
    readyReject = reject;
  });

  let closeResolve = null;
  let closeReject = null;
  const closePromise = new Promise((resolve, reject) => {
    closeResolve = resolve;
    closeReject = reject;
  });

  worker.onmessage = (event) => {
    const data = event.data;
    if (!data || typeof data !== "object" || typeof data.id !== "number") {
      return;
    }

    if (data.id === -1 && readyResolve) {
      const resolveReady = readyResolve;
      const rejectReady = readyReject;
      readyResolve = null;
      readyReject = null;

      if (data.ok) {
        resolveReady();
      } else {
        const reason =
          typeof data.error === "string" && data.error.length > 0 ? `worker init failed: ${data.error}` : "worker init failed";
        rejectReady?.(new Error(reason));
      }
      return;
    }

    if (data.id === 0 && closeResolve) {
      const resolveClose = closeResolve;
      closeResolve = null;
      closeReject = null;
      resolveClose("closed");
    }
  };

  worker.onerror = (event) => {
    const error = asError(event);

    if (readyReject) {
      const rejectReady = readyReject;
      readyResolve = null;
      readyReject = null;
      rejectReady(error);
      return;
    }

    if (closeReject) {
      const rejectClose = closeReject;
      closeResolve = null;
      closeReject = null;
      rejectClose(error);
    }
  };

  worker.postMessage({ type: "init", dbPath });
  await readyPromise;

  worker.postMessage(
    createRunMessage("CREATE TABLE IF NOT EXISTS logs (id INTEGER PRIMARY KEY AUTOINCREMENT, value TEXT NOT NULL)"),
  );

  for (let i = 0; i < writes; i += 1) {
    worker.postMessage(createRunMessage("INSERT INTO logs (value) VALUES (?)", [`${label}-${iteration}-${i}`]));
  }

  try {
    worker.postMessage({ type: "close" });
  } catch {
    if (closeResolve) {
      const resolveClose = closeResolve;
      closeResolve = null;
      closeReject = null;
      resolveClose("postMessage_failed");
    }
  }

  return awaitWorkerCloseWithTimeout(worker, closePromise, closeTimeoutMs, () => {
    if (!closeResolve) {
      return;
    }

    const resolveClose = closeResolve;
    closeResolve = null;
    closeReject = null;
    resolveClose("timeout");
  });
}

export async function triggerRace({ iterations = 3, parallelWorkers = 2, writes = 256, closeTimeoutMs = 10 } = {}) {
  async function launchOneRace(iteration, workerIndex) {
    return hookStorage.run({ iteration, workerIndex }, async () => {
      const dir = await mkdtemp(join(tmpdir(), "bun-worker-sqlite-queue-close-"));
      const dbPath = join(dir, "auxiliary.db");

      try {
        const closePromise = queueWritesAndStartClose(dbPath, "repro", iteration, writes, closeTimeoutMs);

        // Trigger close, then immediately delete the directory without awaiting worker shutdown.
        void closePromise.catch(() => {});
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    });
  }

  for (let iteration = 0; iteration < iterations; iteration += 1) {
    await Promise.all(Array.from({ length: parallelWorkers }, (_, workerIndex) => launchOneRace(iteration, workerIndex)));
  }
}
