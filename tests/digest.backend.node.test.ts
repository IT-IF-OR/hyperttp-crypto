import { afterEach, describe, expect, it, vi } from "vitest";
import * as native from "node:crypto";
import { createDigestBackend } from "../src/utils/digest.js";
import { contentDigest } from "../src/plugins/contentDigest.js";
import { bytesToBase64 } from "../src/utils/encoding.js";
import type { DigestAlgorithm, HttpRequestInput } from "../src/types/index.js";

const encoder = new TextEncoder();
afterEach(() => vi.restoreAllMocks());

describe.each(["hash", "createHash", "webcrypto"])("digest backend: %s", (kind) => {
  const backend = () =>
    createDigestBackend(
      kind === "hash"
        ? native
        : kind === "createHash"
          ? { createHash: native.createHash }
          : undefined,
    );
  it.each<DigestAlgorithm>(["SHA-256", "SHA-384", "SHA-512"])(
    "matches WebCrypto for %s",
    async (algorithm) => {
      const digest = backend();
      for (const text of [
        "",
        "hello",
        "привет 😀",
        "\ud800",
        "a\0b",
        ...[55, 56, 63, 64, 111, 112, 127, 128, 129].map((n) => "z".repeat(n)),
      ]) {
        const bytes = encoder.encode(text);
        const expected = bytesToBase64(
          new Uint8Array(await crypto.subtle.digest(algorithm, bytes)),
        );
        expect(await digest(algorithm, text)).toBe(expected);
        const padded = new Uint8Array(bytes.length + 4);
        padded.set(bytes, 2);
        expect(await digest(algorithm, padded.subarray(2, bytes.length + 2))).toBe(expected);
      }
    },
  );
  it("rejects algorithms outside the supported set", async () => {
    await expect(
      (async () => backend()("MD5" as DigestAlgorithm, "hello"))(),
    ).rejects.toMatchObject({ name: "NotSupportedError" });
  });
});

it("prefers hash and propagates native errors without retrying another backend", () => {
  const failure = new Error("native hash failed");
  const hash = vi.fn(() => {
    throw failure;
  });
  const createHash = vi.fn(native.createHash);
  const digest = vi.spyOn(crypto.subtle, "digest");
  expect(() => createDigestBackend({ hash, createHash })("SHA-256", "hello")).toThrow(failure);
  expect(hash).toHaveBeenCalledWith("sha256", "hello", "base64");
  expect(createHash).not.toHaveBeenCalled();
  expect(digest).not.toHaveBeenCalled();
});

it("uses native hashing in production, snapshots bodies and retains asynchronous headers", async () => {
  const digest = vi
    .spyOn(crypto.subtle, "digest")
    .mockRejectedValue(new Error("must not use WebCrypto"));
  const body = encoder.encode("hello");
  const input = { url: "https://test.local", method: "POST", body, headers: { "x-before": "yes" } };
  const request = { protocol: "rest", input };
  const pending = contentDigest().onRequest!(request);
  expect(pending).toBeInstanceOf(Promise);
  body.fill(120);
  input.headers = { "x-before": "live" };
  const result = (await pending) as { input: HttpRequestInput };
  expect(result).not.toBe(request);
  expect(result.input).not.toBe(input);
  const headers = new Headers(result.input.headers);
  expect(headers.get("content-digest")).toBe(
    "sha-384=:WeF0h3dEjGnea4ANejO7+5/xtGPkQ1TDVTvNucZm+pASWjx5+QOXvfX2oT3oKGhP:",
  );
  expect(headers.get("x-before")).toBe("live");
  expect(input.headers).toEqual({ "x-before": "live" });
  expect(digest).not.toHaveBeenCalled();
});
