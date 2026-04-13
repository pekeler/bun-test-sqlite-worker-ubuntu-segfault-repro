import { Database } from "bun:sqlite";

let db = null;

function resolveValues(message) {
  if (message.valuesLength <= 0) {
    return [];
  }

  const values = Array.from({ length: message.valuesLength });
  for (let i = 0; i < message.valuesLength; i += 1) {
    values[i] = message[`values${i}`];
  }
  return values;
}

function handleInit(message) {
  if (db) {
    postMessage({ id: -1, ok: true });
    return;
  }

  try {
    db = new Database(message.dbPath);
    postMessage({ id: -1, ok: true });
  } catch (error) {
    db = null;
    postMessage({ id: -1, ok: false, error: error instanceof Error ? error.message : String(error) });
  }
}

function handleRun(message) {
  if (!db) {
    return;
  }

  try {
    db.run(message.sql, resolveValues(message));
  } catch {
    // Ignore sqlite write errors: the goal is to keep stressing the worker/sqlite teardown path.
  }
}

function handleClose() {
  if (db) {
    db.close();
    db = null;
  }

  postMessage({ id: 0, ok: true });
  globalThis.close?.();
}

globalThis.onmessage = (event) => {
  const message = event.data;
  switch (message.type) {
    case "init":
      handleInit(message);
      break;
    case "run":
      handleRun(message);
      break;
    case "close":
      handleClose();
      break;
    default:
      break;
  }
};
