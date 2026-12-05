# Crypto stage benchmark

Run from this package, without the core or neighboring repositories:

```sh
bun install
bun run benchmark
```

The `benchmark` script deliberately launches **Node**, even when invoked through Bun,
so that V8 allocation sampling is available. It imports the current TypeScript source via
`tsx` (development dependency); no build is required.

```sh
BENCH_ROUNDS=3 BENCH_ALLOCATION_ITERATIONS=50000 BENCH_JSON_PATH=/tmp/crypto-stages.json bun run benchmark
BENCH_FILTER='^(digest/|hook/|post-digest/)' bun run benchmark
node --import tsx benchmark/stages.bench.mjs --case hook/string-record
bun benchmark/stages.bench.mjs
deno run -A --sloppy-imports benchmark/stages.bench.mjs
```

## Scenarios and settings

Stages cover string/JSON encoding, preencoded WebCrypto digest, encoding + digest,
Base64, native header construction/set, request copying, complete post-digest work,
actual `contentDigest` hooks, and the `withCrypto` wrapper. The fixed payload is
`{"id":1}` (8 UTF-8 bytes). SHA-384 matches the production default.

The isolated `digest/preencoded` and `encode+digest/string` scenarios explicitly
measure WebCrypto. Complete hooks use the package's selected production backend:
native `node:crypto.hash()` or `createHash()` when available, otherwise WebCrypto.
These are not interchangeable measurements of the same backend.

| Variable                      | Default | Purpose                           |
| ----------------------------- | ------: | --------------------------------- |
| `BENCH_ROUNDS`                |       3 | Independent rounds per scenario   |
| `BENCH_WARMUP_MS`             |     300 | Warmup duration per scenario      |
| `BENCH_DURATION_MS`           |     500 | Throughput measurement duration   |
| `BENCH_ALLOCATION_ITERATIONS` |   50000 | Operations in the allocation pass |

Set `BENCH_FILTER` to a regular expression matching scenario names,
`BENCH_SKIP_ALLOCATIONS=1` to disable sampling, or `BENCH_JSON_PATH` to write raw
rounds and top allocation sites to a JSON file.

Each scenario/round runs in a fresh process. Throughput and allocation sampling never
overlap. Bun and Deno run timing measurements without allocation sampling.

## Interpretation

- Timings are amortized wall-clock µs/op, **not latency percentiles** or CPU-only time.
- Independent stages are **not additive**: optimization, scheduling, and object lifetimes differ.
- Sync stages use a synchronous loop; async stages await every operation. Compare the
  corresponding controls rather than attributing harness overhead to a stage.
- Every result is consumed through a sink. Hooks are checked for the expected digest,
  new request/input objects, and unchanged original headers before measurement.
- `digest/preencoded` includes WebCrypto validation, native hashing and async scheduling;
  this benchmark does not separate those internal components.
- Sampled B/op is approximate V8 JS-heap allocation, including collected objects, not
  retained memory, exact per-request allocation, or total process/native/external allocation.
- This measures digest-only crypto, not HMAC, incoming verification, core or networking.
- Synchronous native hashing blocks the calling thread. Sequential throughput does not
  establish event-loop responsiveness or server latency under load.

## Production paths

Content-Digest passes validated JSON text directly to the digest backend. Native hashing
encodes it internally; the WebCrypto fallback retains `TextEncoder` encoding. The shared
validator snapshots children before recursion, preserving getter/iterator ordering.
`encode/json-validation-stringify` measures preparation without UTF-8 encoding, while
`encode/json-validation-stringify-utf8` retains the byte-oriented path used by HMAC.

Headers use native `new Headers(input.headers)` followed by `set()`. Manual record
construction is not an equivalent replacement for arbitrary `HeadersInit`, including
proxies, accessors and iterables. Rejected header and third-party hashing experiments
are not included in this benchmark or its dependencies.
