#!/usr/bin/env bun
import { fileURLToPath } from "node:url";

function parseRuns(argv) {
  if (argv.length === 0) {
    return 100;
  }

  if (argv.length !== 1) {
    throw new Error(`Expected at most one argument: runs, got ${argv.join(" ")}`);
  }

  const runs = Number.parseInt(argv[0] ?? "", 10);
  if (!Number.isFinite(runs) || runs < 1) {
    throw new Error(`Expected a positive integer for runs, got ${argv[0]}`);
  }

  return runs;
}

const runs = parseRuns(Bun.argv.slice(2));
const reproTestPath = fileURLToPath(new URL("./repro.test.js", import.meta.url));
const sidecarTestPath = fileURLToPath(new URL("./async_hooks_sidecar.test.js", import.meta.url));

for (let i = 1; i <= runs; i += 1) {
  console.log(`repro run ${i}/${runs}`);

  const child = Bun.spawnSync({
    cmd: [process.execPath, "test", "--concurrent", reproTestPath, sidecarTestPath, "--timeout", "10000"],
    stdin: "ignore",
    stdout: "inherit",
    stderr: "inherit",
  });

  if (child.exitCode !== 0) {
    process.exit(child.exitCode ?? 1);
  }
}
