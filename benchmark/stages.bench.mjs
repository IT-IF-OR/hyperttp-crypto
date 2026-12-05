import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { contentDigest } from "../src/plugins/contentDigest.ts";

import { withCrypto } from "../src/plugin.ts";
import { bodyToBytes, bytesToBase64, jsonBodyToString } from "../src/utils/encoding.ts";

const isBun = typeof Bun !== "undefined";
const isDeno = typeof Deno !== "undefined";
const runtime = isBun
  ? `Bun ${Bun.version}`
  : isDeno
    ? `Deno ${Deno.version.deno}`
    : `Node ${process.version}`;
function positive(name, fallback) {
  const n = Number(process.env[name]);
  return Number.isSafeInteger(n) && n > 0 ? n : fallback;
}
const settings = {
  rounds: positive("BENCH_ROUNDS", 3),
  warmupMs: positive("BENCH_WARMUP_MS", 300),
  durationMs: positive("BENCH_DURATION_MS", 500),
  iterations: positive("BENCH_ALLOCATION_ITERATIONS", 50000),
};
const encoder = new TextEncoder();
const text = '{"id":1}';
const object = { id: 1 };
const bytes = encoder.encode(text);
const hash = await crypto.subtle.digest("SHA-384", bytes);
const hashBytes = new Uint8Array(hash);
const base64 = bytesToBase64(hashBytes);
const digestHeader = `sha-384=:${base64}:`;
const headers = { "content-type": "application/json" };
const nativeHeaders = new Headers(headers);
const outputHeaders = new Headers(headers);
outputHeaders.set("content-digest", digestHeader);
const req = {
  protocol: "rest",
  input: { method: "POST", url: "https://bench.test/items", headers, body: text },
};
const objectReq = { ...req, input: { ...req.input, body: object } };
const binaryReq = { ...req, input: { ...req.input, body: bytes } };
const nativeReq = { ...req, input: { ...req.input, headers: nativeHeaders } };
const digest = contentDigest();
const combined = withCrypto();
const context = { config: {} };
let sink;
const cases = [
  { name: "control/sync", run: () => bytes },
  { name: "control/resolved-promise", async: true, run: () => Promise.resolve(bytes) },
  { name: "encode/string", run: () => bodyToBytes(text) },
  { name: "encode/json-validation-stringify", run: () => jsonBodyToString(object) },
  { name: "encode/json-validation-stringify-utf8", run: () => bodyToBytes(object) },
  { name: "digest/preencoded", async: true, run: () => crypto.subtle.digest("SHA-384", bytes) },
  {
    name: "encode+digest/string",
    async: true,
    run: () => crypto.subtle.digest("SHA-384", bodyToBytes(text)),
  },
  { name: "base64/view+encode", run: () => bytesToBase64(new Uint8Array(hash)) },
  { name: "base64/prebuilt-view", run: () => bytesToBase64(hashBytes) },
  { name: "header/value", run: () => `sha-384=:${base64}:` },
  { name: "headers/record-clone", run: () => new Headers(headers) },
  {
    name: "headers/record-clone+set",
    run: () => {
      const h = new Headers(headers);
      h.set("content-digest", digestHeader);
      return h;
    },
  },

  {
    name: "headers/native-clone+set",
    run: () => {
      const h = new Headers(nativeHeaders);
      h.set("content-digest", digestHeader);
      return h;
    },
  },
  {
    name: "request/copy",
    run: () => ({ ...req, input: { ...req.input, headers: outputHeaders } }),
  },
  {
    name: "post-digest/all",
    run: () => {
      const value = bytesToBase64(new Uint8Array(hash));
      const h = new Headers(req.input.headers);
      h.set("content-digest", `sha-384=:${value}:`);
      return { ...req, input: { ...req.input, headers: h } };
    },
  },
  { name: "hook/string-record", async: true, run: () => digest.onRequest(req) },
  { name: "hook/string-native-headers", async: true, run: () => digest.onRequest(nativeReq) },
  { name: "hook/json", async: true, run: () => digest.onRequest(objectReq) },
  { name: "hook/binary", async: true, run: () => digest.onRequest(binaryReq) },
  { name: "withCrypto/string", async: true, run: () => combined.onRequest(req, context) },
];

async function check() {
  for (const input of [req, objectReq, binaryReq, nativeReq]) {
    const result = await digest.onRequest(input);
    assert.equal(new Headers(result.input.headers).get("content-digest"), digestHeader);
    assert.notEqual(result, input);
    assert.notEqual(result.input, input.input);
    assert.equal(new Headers(input.input.headers).has("content-digest"), false);
  }
}

async function loop(test, durationMs) {
  const start = performance.now();
  let operations = 0;
  if (test.async) {
    do {
      for (let i = 0; i < 128; i++) {
        sink = await test.run();
        operations++;
      }
    } while (performance.now() - start < durationMs);
  } else {
    do {
      for (let i = 0; i < 128; i++) {
        sink = test.run();
        operations++;
      }
    } while (performance.now() - start < durationMs);
  }
  return ((performance.now() - start) * 1000) / operations;
}

async function allocations(test) {
  if (isBun || isDeno || process.env.BENCH_SKIP_ALLOCATIONS === "1") return {};
  const { Session } = await import("node:inspector");
  const session = new Session();
  const post = (method, params = {}) =>
    new Promise((resolve, reject) => {
      session.post(method, params, (error, result) => (error ? reject(error) : resolve(result)));
    });
  session.connect();
  try {
    await post("HeapProfiler.enable");
    await post("HeapProfiler.startSampling", {
      samplingInterval: 1024,
      includeObjectsCollectedByMajorGC: true,
      includeObjectsCollectedByMinorGC: true,
    });
    if (test.async) {
      for (let i = 0; i < settings.iterations; i++) sink = await test.run();
    } else {
      for (let i = 0; i < settings.iterations; i++) sink = test.run();
    }
    const { profile } = await post("HeapProfiler.stopSampling");
    const sites = new Map();
    const pending = [profile.head];
    let sampledBytes = 0;
    while (pending.length) {
      const node = pending.pop();
      sampledBytes += node.selfSize;
      if (node.selfSize) {
        const f = node.callFrame;
        const key = `${f.functionName || "(anonymous)"} ${f.url}:${f.lineNumber + 1}`;
        sites.set(key, (sites.get(key) ?? 0) + node.selfSize);
      }
      pending.push(...node.children);
    }
    return {
      bytesPerOperation: sampledBytes / settings.iterations,
      topSites: [...sites]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([site, n]) => ({ site, bytesPerOperation: n / settings.iterations })),
    };
  } finally {
    session.disconnect();
  }
}

if (process.argv[2] === "--case") {
  const test = cases.find((c) => c.name === process.argv[3]);
  assert.ok(test, "Unknown case");
  await check();
  await loop(test, settings.warmupMs);
  const usPerOperation = await loop(test, settings.durationMs);
  console.log(JSON.stringify({ name: test.name, usPerOperation, ...(await allocations(test)) }));
} else {
  const selected = cases.filter(
    (c) => !process.env.BENCH_FILTER || new RegExp(process.env.BENCH_FILTER).test(c.name),
  );
  assert.ok(selected.length, "No matching cases");
  console.log(`${runtime}; SHA-384; ${bytes.length}-byte payload; ${JSON.stringify(settings)}`);
  console.log(
    "Independent stages, NOT additive timings. Async digest includes runtime scheduling. Sync/async controls include their respective loop overhead. V8 sampling excludes native/external allocations.",
  );
  const results = [];
  for (let round = 0; round < settings.rounds; round++) {
    const offset = round % selected.length;
    for (const test of [...selected.slice(offset), ...selected.slice(0, offset)]) {
      const args = isDeno ? ["run", "-A", "--sloppy-imports"] : process.execArgv;
      const child = spawnSync(
        process.execPath,
        [...args, fileURLToPath(import.meta.url), "--case", test.name],
        {
          encoding: "utf8",
          env: process.env,
          timeout: 120000,
        },
      );
      assert.equal(child.status, 0, `${test.name}: ${child.error ?? child.stderr}`);
      const row = { round: round + 1, ...JSON.parse(child.stdout.trim()) };
      results.push(row);
      console.log(JSON.stringify(row));
    }
  }
  const median = (values) => {
    values.sort((a, b) => a - b);
    const mid = Math.floor(values.length / 2);
    return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
  };
  console.table(
    selected.map((test) => {
      const rows = results.filter((r) => r.name === test.name);
      return {
        stage: test.name,
        "median µs/op": median(rows.map((r) => r.usPerOperation)).toFixed(3),
        "median sampled B/op":
          rows[0].bytesPerOperation === undefined
            ? "unsupported/disabled"
            : median(rows.map((r) => r.bytesPerOperation)).toFixed(1),
      };
    }),
  );
  if (process.env.BENCH_JSON_PATH) {
    await writeFile(
      process.env.BENCH_JSON_PATH,
      JSON.stringify({ runtime, settings, results }, null, 2),
    );
  }
}
