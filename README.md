# @hyperttp/crypto

[English](https://github.com/IT-IF-OR/hyperttp-crypto) · [Русский](https://github.com/IT-IF-OR/hyperttp-crypto/blob/main/lang/ru/README.md)

Cryptographic plugins for [HyperTTP](https://github.com/dirold2/hyperttp): HTTP Content-Digest, HMAC request signing, signature verification, and replay protection.

## Features

- `contentDigest()` generates a `Content-Digest` request header from the body.
- `hmacSigner()` signs the canonical method, origin, path/query, body, timestamp, nonce and selected headers.
- `withCrypto()` calculates the digest and then optionally signs with HMAC.
- `verifyHmac()` verifies the HMAC and timestamp window on the server.
- `verifyIncomingRequest()` additionally consumes a nonce atomically for replay protection.

Supported algorithms: `SHA-256`, `SHA-384`, and `SHA-512`.

**Digest backend:** Content-Digest prefers `node:crypto.hash()` (Node 20.12+/21.7+), falls back to `createHash()` when the one-shot API is missing, and uses WebCrypto when `node:crypto` is unavailable. Backend selection happens once at module initialization via a guarded dynamic import (top-level await). Browser bundlers must support that module format and leave the unavailable optional Node import external; automatic browser-bundle compatibility is not guaranteed. HMAC continues to use WebCrypto. Strings and validated JSON serialization are passed directly to native hashing, avoiding an intermediate `TextEncoder` buffer; the WebCrypto fallback still encodes them as UTF-8. Native hashing is synchronous and blocks the calling thread for large bodies. Hashing errors propagate without retrying another backend.

## Installation

```sh
npm install @hyperttp/crypto @hyperttp/types
```

The current peer dependency is `@hyperttp/types ^0.5.8`; install the HyperTTP client/core used by your application separately. Examples assume an already configured `client`, and an incoming Web `Request` named `request` inside a server handler. Register the plugin once; if your client already installs crypto, configure that instance instead. `process.env.HMAC_SECRET!` illustrates server-side Node configuration: the application must validate a non-empty secret or obtain it from its runtime's secure configuration.

## Quick start

### Body integrity header only

`withCrypto()` without options generates a SHA-384 `Content-Digest` for a non-null/non-undefined body, without HMAC. Signing has no safe default secret. This generates a header; it does not automatically verify incoming or outgoing responses. An unauthenticated digest alone does not establish the sender's identity.

SHA-384 is the default for Content-Digest, HMAC signing, and HMAC verification. This changes generated digests and signatures compared with the previous SHA-256 default. For compatibility, explicitly set `algorithm: "SHA-256"` in the digest and HMAC options, and use the same HMAC algorithm on the verifier. Explicit SHA-256 and SHA-512 remain supported.

```ts
import { withCrypto } from "@hyperttp/crypto";

client.use(withCrypto());
```

### Digest and HMAC signing

Load the secret from protected server configuration, never a public client bundle:

```ts
import { withCrypto } from "@hyperttp/crypto";

client.use(
  withCrypto({
    hmac: {
      secret: process.env.HMAC_SECRET!,
      nonceHeaderName: "x-nonce",
      includeHeaders: ["content-digest", "content-type"],
    },
  }),
);
```

| Header | Meaning |
| --- | --- |
| `content-digest` | Body hash in HTTP Content-Digest structured-field format. |
| `x-timestamp` | Signing time in Unix milliseconds, included in HMAC. |
| `x-signature` | Hex-encoded HMAC. |
| `x-nonce` | Random UUID, only when `nonceHeaderName` is configured. |

Include `content-digest` in `includeHeaders` to protect its value with HMAC. The list and order of `includeHeaders` must match between signer and verifier.

`withCrypto()`, `contentDigest()`, and `hmacSigner()` process only requests with `protocol: "rest"`. All other protocols (including WebRTC, gRPC, and `http`) pass through unchanged, without signing or digest generation.

## Configuration and pipeline

```ts
import { withCrypto } from "@hyperttp/crypto";

client.use(
  withCrypto({
    digest: {
      algorithm: "SHA-512",
      headerName: "content-digest",
    },
    hmac: {
      secret: process.env.HMAC_SECRET!,
      algorithm: "SHA-512",
      headerName: "x-signature",
      timestampHeaderName: "x-timestamp",
      nonceHeaderName: "x-nonce",
      includeHeaders: ["content-digest", "content-type"],
    },
  }),
);
```

Set `digest: false` to disable digest generation:

```ts
client.use(
  withCrypto({
    digest: false,
    hmac: { secret: process.env.HMAC_SECRET! },
  }),
);
```

Use `contentDigest(options)` and `hmacSigner(options)` for separate plugins.

`withCrypto()` reads `context.config.crypto`; an explicit options object takes precedence as a whole, without merging. Digest defaults to enabled, HMAC to disabled. `includeHeaders` defaults to an empty list. HMAC accepts a string secret (UTF-8) or `ArrayBuffer`; the signer imports its key lazily and reuses it within the plugin instance. Without `nonceHeaderName`, the signer does not generate a nonce, while `verifyIncomingRequest()` requires `x-nonce` by default.

All request crypto plugins run in `FORMAT`. Register them after plugins that transform the body or signed headers; when using separate plugins, register `contentDigest()` before `hmacSigner()`. Do not modify signed data afterward. The core pipeline implementation is not part of this package, so check ordering in your HyperTTP integration.

**Timing:** when HMAC is disabled, `withCrypto()` directly returns the digest hook result. REST requests with a body therefore return the digest hook's Promise and add the digest header after an await boundary; bypassed requests (non-REST, invalid crypto input, or `digest: false`) return their unchanged request synchronously. Treat plugin hook results as `Promise | value` as defined by `@hyperttp/types`.

**Migration:** the default header is `Content-Digest` (RFC 9530), not the older `Digest`. Update header lookups and `includeHeaders` on both signing and verifying sides to `content-digest`. A custom `headerName` changes only the name, not the structured field format.

## Server verification

### HMAC and timestamp window

Extract the signature headers and pass the original URL, method, exact body and headers to `verifyHmac()`:

```ts
import { verifyHmac } from "@hyperttp/crypto";

const headers = new Headers(request.headers);
const valid = await verifyHmac(
  {
    url: request.url,
    method: request.method,
    body: await request.arrayBuffer(),
    headers,
  },
  {
    secret: process.env.HMAC_SECRET!,
    timestamp: headers.get("x-timestamp") ?? "",
    nonce: headers.get("x-nonce") ?? undefined,
    signature: headers.get("x-signature") ?? "",
    includeHeaders: ["content-digest", "content-type"],
    maxAgeMs: 5 * 60 * 1000,
  },
);

if (!valid) {
  return new Response("Unauthorized", { status: 401 });
}
```

`maxAgeMs` defaults to `300_000` (5 minutes). Past and future timestamps are accepted within this deviation from `now` (default `Date.now()`). `verifyHmac()` does not store nonces or prevent signature reuse by itself. Supply a positive finite `maxAgeMs` and valid `now`: these configuration values are not validated.

Preserve the exact transmitted body bytes and the client's signed public URL, including origin and query; an internal reverse-proxy URL may differ. The verification examples are alternatives for separate handlers: read a `Request` body once. These functions return `Promise<boolean>`; URL/body/header conversion, WebCrypto and nonce-store errors may reject rather than return `false`.

### Replay protection

For nonce-bearing requests, use `verifyIncomingRequest()`. `NonceStore.consume()` must **atomically** record the nonce and return `false` if already consumed. Verification reads `x-signature`, `x-timestamp`, and `x-nonce` (names are configurable), checks HMAC first, then calls `consume(nonce, maxAgeMs)`.

**Replay window:** the supplied `ttlMs` equals `maxAgeMs`, not the full remaining timestamp acceptance window. Since future timestamps are accepted, retaining a nonce for exactly `ttlMs` can expire it while the signature remains valid. Retain nonces for the full acceptance window — for example, `2 * ttlMs` for the current symmetric clock tolerance — and share atomic storage across all verifying nodes. The example assumes a Redis client with `set(key, value, { NX, PX })`; scope the namespace to your application's key/verifier domain.

```ts
import { verifyIncomingRequest } from "@hyperttp/crypto";
import type { NonceStore } from "@hyperttp/crypto";

const nonceStore: NonceStore = {
  async consume(nonce, ttlMs) {
    // Retain for the full symmetric timestamp acceptance window.
    const result = await redis.set(`nonce:${nonce}`, "1", {
      NX: true,
      PX: 2 * ttlMs,
    });
    return result === "OK";
  },
};

const valid = await verifyIncomingRequest(
  {
    url: request.url,
    method: request.method,
    body: await request.arrayBuffer(),
    headers: request.headers,
  },
  {
    secret: process.env.HMAC_SECRET!,
    nonceStore,
    includeHeaders: ["content-digest", "content-type"],
    maxAgeMs: 5 * 60 * 1000,
  },
);

if (!valid) {
  return new Response("Unauthorized", { status: 401 });
}
```

Do not implement nonce storage with separate `has()` and `set()` calls: concurrent requests can both pass before either stores the nonce. Use an atomic storage operation such as Redis `SET ... NX PX`, or a table with a unique key and TTL.

## Canonical HMAC string

`buildCanonicalString()` produces newline-delimited text in this order:

```text
hyperttp-hmac-v1
<METHOD>
<ORIGIN>
<PATH_AND_QUERY>
<TIMESTAMP>
<NONCE>
<BASE64_EXACT_BODY_BYTES>
<SELECTED_HEADER_NAME>:<VALUE>
...
```

- Method is uppercased.
- Origin and path/query come from an absolute URL.
- Selected header names are lowercased.
- `includeHeaders` order is part of the protocol.
- Strings, `ArrayBuffer`, and `ArrayBufferView` use their exact bytes; JSON values use `JSON.stringify()`.
- An omitted HMAC body is empty bytes; `null` is signed as JSON `null`, although Content-Digest generation skips null/undefined.

For cross-language integrations, pass an already serialized string or binary body. `JSON.stringify()` is not a cross-implementation JSON canonicalization standard.

Unsupported bodies (`FormData`, `Blob`, streams, cyclic objects, non-JSON values, and objects with `toJSON`) throw `TypeError`. Serialize them to the exact transmitted bytes first.

## Public API

```ts
export { contentDigest, hmacSigner, verifyHmac, verifyIncomingRequest, withCrypto };
export { bodyToBytes, buildCanonicalString, timingSafeEqualHex };
export type {
  CanonicalOptions,
  ContentDigestOptions,
  CryptoBody,
  DigestAlgorithm,
  HmacSignerOptions,
  HmacVerificationOptions,
  HttpRequestInput,
  IncomingHmacVerificationOptions,
  JsonPrimitive,
  JsonValue,
  NonceStore,
  WithCryptoOptions,
};
```

## Security

- Never ship an HMAC secret in browser code, a mobile bundle, or a public repository.
- Check timestamps, sign nonces, and implement atomic `consume()` wherever replay is unacceptable.
- Match algorithms, header names and `includeHeaders` on both sides.
- Sign `content-digest` and critical business headers through `includeHeaders`.
- Rotate secrets if compromise is suspected.

## Testing

Install development dependencies with `bun install`. The browser provider is pinned to
`@vitest/browser-playwright@5.1.2`, matching the installed Vitest version. If Chromium
is not already cached, install it using the local Playwright CLI (downloads a browser):

```sh
node ./node_modules/playwright/cli.js install chromium
```

Run these commands from this package directory:

```sh
bun run test:node     # Node.js, local Vitest
bun run test:bun      # Vitest running under Bun (--bun)
bun run test:deno     # Vitest running under Deno with Node compatibility
bun run test:browser  # Shared suite in real headless Chromium via Playwright
bun run test:all      # All four, stopping at the first failure
bun run typecheck
bun run lint
bun run format:check
```

`bun run test` remains unchanged. Deno uses the existing `node_modules` directory
(`--node-modules-dir=manual`) and grants all permissions (`-A`) to the test runner;
this is not a permission-restricted Deno test. Browser execution requires Node.js
for the test server and Playwright's Chromium with its platform dependencies.
The matrix was verified with Node.js 26.13.1, Bun 1.4.5, Deno 2.9.8, and Playwright
1.65.2; it does not establish support for older runtime versions or other browsers.

The browser suite exercises WebCrypto digest/HMAC and allocation regressions,
including shared and resizable storage. Its test server sends COOP/COEP headers
to enable cross-origin isolation for `SharedArrayBuffer`; WebCrypto also requires
a secure context (the local test server qualifies). Only native `node:crypto`
backend assertions in `*.node.test.ts` are excluded from the browser suite.

## License

[MIT](./LICENSE)
