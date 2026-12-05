import { afterEach, expect, it, vi } from "vitest";
import { contentDigest } from "../src/plugins/contentDigest.js";
import { withCrypto } from "../src/plugin.js";
import { verifyHmac } from "../src/plugins/hmacVerifier.js";
import { bodyToBytes, bytesToBase64 } from "../src/utils/encoding.js";
import type { DigestAlgorithm, HttpRequestInput } from "../src/types/index.js";

afterEach(() => vi.restoreAllMocks());

it.each([
  { id: 1 },
  { nested: [null, true, 1, "привет 😀", "\ud800"] },
  [1, false, { text: "hello" }],
  Object.assign(Object.create(null), { id: 1 }),
  42,
  false,
])("digests JSON bodies identically to the byte encoding: %j", async (body) => {
  const expected = bytesToBase64(
    new Uint8Array(await crypto.subtle.digest("SHA-384", bodyToBytes(body))),
  );
  const request = { protocol: "rest", input: { url: "https://test.local", method: "POST", body } };
  const result = (await contentDigest().onRequest!(request)) as { input: HttpRequestInput };
  expect(new Headers(result.input.headers).get("content-digest")).toBe(`sha-384=:${expected}:`);
});

it("retains JSON getter order and propagates getter failures", async () => {
  const reads: string[] = [];
  const body = {
    get first() {
      reads.push("first");
      return {
        get nested() {
          reads.push("nested");
          return 1;
        },
      };
    },
    get second() {
      reads.push("second");
      return 2;
    },
  };
  const expected = bodyToBytes(body);
  const expectedReads = reads.splice(0);
  const request = { protocol: "rest", input: { url: "https://test.local", method: "POST", body } };
  const result = (await contentDigest().onRequest!(request)) as { input: HttpRequestInput };
  expect(reads).toEqual(expectedReads);
  expect(new Headers(result.input.headers).get("content-digest")).toBe(
    `sha-384=:${bytesToBase64(new Uint8Array(await crypto.subtle.digest("SHA-384", expected)))}:`,
  );

  const failure = new Error("body getter failed");
  const invalid = {
    get value(): never {
      throw failure;
    },
  };
  await expect(
    contentDigest().onRequest!({
      protocol: "rest",
      input: { url: "https://test.local", method: "POST", body: invalid },
    }),
  ).rejects.toBe(failure);
});

it("keeps invalid native-path inputs as rejected hook results", async () => {
  const request = {
    protocol: "rest",
    input: { url: "https://test.local", method: "POST", body: "hello" },
  };
  const result = contentDigest({ algorithm: "MD5" as DigestAlgorithm }).onRequest!(request);
  expect(result).toBeInstanceOf(Promise);
  await expect(result).rejects.toMatchObject({ name: "NotSupportedError" });
});

it("signs and verifies HMAC after a native Content-Digest", async () => {
  const input = { url: "https://test.local", method: "POST", body: "hello" };
  const result = (await withCrypto({
    hmac: { secret: "test-secret", includeHeaders: ["content-digest"] },
  }).onRequest!({ protocol: "rest", input })) as { input: HttpRequestInput };
  const headers = new Headers(result.input.headers);
  expect(headers.has("content-digest")).toBe(true);
  await expect(
    verifyHmac(
      { ...result.input, headers },
      {
        secret: "test-secret",
        includeHeaders: ["content-digest"],
        timestamp: headers.get("x-timestamp")!,
        signature: headers.get("x-signature")!,
      },
    ),
  ).resolves.toBe(true);
});
