# Changelog

## [3.0.4] - 2026-12-04

### Changed

- Update the `@hyperttp/types` dependency requirement to `^0.5.8`.
- **Breaking:** SHA-384 is now the default algorithm for `Content-Digest`, HMAC signing, and HMAC verification. Set `algorithm: "SHA-256"` explicitly on compatible digest and HMAC peers to retain the previous default.
- **Breaking:** the default digest header is now `Content-Digest` (RFC 9530). Update signed `includeHeaders` and header lookups on both sides to `content-digest`.
- `withCrypto()` preserves synchronous hook results when it has no HMAC continuation: bypassed requests and `digest: false` return unchanged requests synchronously, while digesting a body remains asynchronous.
- Content-Digest selects its hashing backend once at module initialization: `node:crypto.hash()` when available, then `createHash()`, otherwise WebCrypto. Native hashing receives strings and validated JSON directly; its errors propagate without retrying another backend.
- Standalone `hmacSigner()` now runs in `FORMAT`, consistently with `withCrypto()`. Register crypto plugins after body and signed-header transformations.

### Fixed

- Unsupported runtime body values now throw a `TypeError` instead of being silently serialized as unrelated JSON.
- HMAC verification accepts uppercase hexadecimal signatures.
- Default `withCrypto()` options no longer recreate the digest plugin on every request.
- Corrected the test import after moving `withCrypto()` to `src/plugin.ts`.

### Added

- Added local Vitest scripts for Node.js, Bun, Deno (Node compatibility), and real headless Chromium, plus a fail-fast four-runtime matrix. The Playwright browser provider is pinned to Vitest 5.1.2.
- Separated native crypto backend assertions from shared browser tests without skipping shared regressions; documented runtime prerequisites in English and Russian.
- Reproducible crypto stage benchmarks and backend/allocation regression tests.

### Tooling

- Consolidate test typechecking in root-level `tsconfig.test.json` and remove the nested `tests/tsconfig.json` configuration.
- Add GitHub Actions quality/build checks and Node.js, Bun, Deno, and Chromium runtime jobs; create a missing `v<version>` tag only after all required jobs succeed on a push to `main`, without replacing existing tags.

## [1.0.2] — 2026-08-30

### Added

- Module augmentation for `HyperClientOptions.crypto`, accepting `WithCryptoOptions` directly in HyperTTP client configuration.

### Changed

- `withCrypto()` now uses `context.config.crypto` when no explicit plugin options are provided.
- Explicit `withCrypto(options)` configuration takes precedence over `HyperClientOptions.crypto`.

## [1.0.1] — 2026-08-30

### Changed

- `withCrypto()` is compatible with clients that register plugins as `HyperPlugin<unknown>` and safely skips unsupported request inputs.

## [1.0.0] — 2026-08-30

### Added

- `contentDigest()` for generating HTTP `Digest` headers from supported request bodies.
- `hmacSigner()` for HMAC request signing with timestamp, optional nonce, origin, path/query, exact body bytes, and selected headers.
- `withCrypto()` to compose Digest generation and optional HMAC signing as one HyperTTP plugin.
- `verifyHmac()` for server-side HMAC and timestamp-freshness verification.
- `verifyIncomingRequest()` and atomic `NonceStore` support for replay protection.
- Canonical request, byte-encoding, hexadecimal, Base64, and timing-safe comparison utilities.
- Russian documentation with client, server verification, and nonce-store examples.

### Changed

- Exported plugins and utilities now include bilingual `@ru` and `@en` JSDoc documentation.

### Security

- HMAC canonicalization binds the request method, origin, path and query, timestamp, nonce, body bytes, and explicitly selected headers.
- Replay protection requires an atomic nonce-consumption operation, preventing concurrent reuse of the same nonce.
