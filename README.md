# Bun Ubuntu `bun:test` + `bun:sqlite` worker segfault repro

This repo reproduces an intermittent Bun crash on `ubuntu-latest` with Bun `1.3.12`.

The repro shape is intentionally small but still keeps the pieces that mattered in reduction:

- `bun test --concurrent`
- a worker module that opens a file-backed `bun:sqlite` database
- queued sqlite writes
- `close` posted to the worker
- parent-side `worker.terminate()` after close or timeout
- temp directory deletion without awaiting worker shutdown
- a second test file that keeps `node:async_hooks` active

## Local run

```bash
bun run repro
```

To loop it repeatedly:

```bash
bun run repro:ci 8000
```

Environment variables:

- `REPRO_ITERATIONS` default `3`
- `REPRO_PARALLEL_WORKERS` default `2`
- `REPRO_WRITES` default `256`
- `REPRO_CLOSE_TIMEOUT_MS` default `10`

## GitHub Actions

The included workflow runs the smallest proven Ubuntu configuration:

- `REPRO_ITERATIONS=3`
- `REPRO_PARALLEL_WORKERS=2`
- `REPRO_WRITES=256`
- `REPRO_CLOSE_TIMEOUT_MS=10`
- `20000` loop iterations at the workflow level
- `3` identical Ubuntu jobs in parallel

One observed Ubuntu failure from this exact shape:

```text
Bun v1.3.12 (700fc117) Linux x64
Features: jsc tsconfig workers_spawned(6) workers_terminated(5)
panic: Segmentation fault at address 0x18
```

The crash is intermittent, so rerunning the workflow may be necessary.
