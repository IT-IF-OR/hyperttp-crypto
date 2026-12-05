import { describe, expect, it, vi } from "vitest";
import { contentDigest } from "../src/plugins/contentDigest.js";
import { verifyIncomingRequest } from "../src/plugins/incomingRequestVerifier.js";
import { hmacSigner } from "../src/plugins/hmacSigner.js";
import { verifyHmac } from "../src/plugins/hmacVerifier.js";
import { withCrypto } from "../src/plugin.js";
import { buildCanonicalString } from "../src/utils/canonical.js";
import { bodyToBytes, bytesToBase64 } from "../src/utils/encoding.js";
import { timingSafeEqualHex } from "../src/utils/timingSafe.js";
import type { HttpRequestInput } from "../src/types/index.js";

// Preserve legacy WebCrypto sequencing coverage; native paths have dedicated tests.
vi.mock("../src/utils/digest.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/utils/digest.js")>();
  return { ...actual, digestBase64: actual.createDigestBackend() };
});

const testNonce = "00000000-0000-4000-8000-000000000001" as const;

function pluginInput(result: unknown): HttpRequestInput {
  if (!result || typeof result !== "object" || !("input" in result)) {
    throw new TypeError("Expected the plugin to continue the request pipeline");
  }

  return (result as { input: HttpRequestInput }).input;
}

const request = {
  url: "https://api.example.test:8443/v1/items?limit=10",
  method: "POST",
  body: { id: 1 },
  headers: new Headers({ "x-request-id": "request-1" }),
} as const;

async function createSignedRequest() {
  const plugin = hmacSigner({
    secret: "secret",
    nonceHeaderName: "x-nonce",
    includeHeaders: ["x-request-id"],
  });
  const result = await plugin.onRequest!({ protocol: "rest", input: request });
  return pluginInput(result);
}

describe("crypto plugin", () => {
  it.each(["webrtc", "grpc", "http", "custom"])(
    "leaves %s requests untouched in every outgoing crypto plugin",
    async (protocol) => {
      const plugins = [
        contentDigest(),
        hmacSigner({ secret: "secret" }),
        withCrypto({ hmac: { secret: "secret" } }),
      ];
      for (const plugin of plugins) {
        for (const input of [request, null, { body: new Blob(["unsupported"]) }]) {
          const req = { protocol, input };
          expect(await plugin.onRequest!(req as never)).toBe(req);
        }
      }
    },
  );

  it.each([undefined, "SHA-256", "SHA-384", "SHA-512"] as const)(
    "uses SHA-384 by default and respects explicit algorithms: %s",
    async (algorithm) => {
      const selected = algorithm ?? "SHA-384";
      const input = { ...request, body: "hello" };
      const result = await withCrypto({
        digest: { algorithm },
        hmac: { secret: "secret", algorithm },
      }).onRequest!({ protocol: "rest", input });
      const signed = pluginInput(result);
      const headers = new Headers(signed.headers);
      const expectedDigest = bytesToBase64(
        new Uint8Array(await crypto.subtle.digest(selected, bodyToBytes(input.body))),
      );
      expect(headers.get("content-digest")).toBe(`${selected.toLowerCase()}=:${expectedDigest}:`);
      const timestamp = headers.get("x-timestamp")!;
      const signature = headers.get("x-signature")!;
      const key = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode("secret"),
        { name: "HMAC", hash: selected },
        false,
        ["sign"],
      );
      const expectedSignature = new Uint8Array(
        await crypto.subtle.sign(
          "HMAC",
          key,
          new TextEncoder().encode(buildCanonicalString({ ...input, timestamp })),
        ),
      );
      expect(signature).toBe(
        Array.from(expectedSignature, (byte) => byte.toString(16).padStart(2, "0")).join(""),
      );
      await expect(
        verifyHmac(signed, { secret: "secret", algorithm, timestamp, signature }),
      ).resolves.toBe(true);
      await expect(
        verifyHmac(signed, {
          secret: "secret",
          algorithm: selected === "SHA-384" ? "SHA-256" : "SHA-384",
          timestamp,
          signature,
        }),
      ).resolves.toBe(false);
    },
  );

  it("runs digest and signing in the same format phase", () => {
    expect(contentDigest().phase).toBe("FORMAT");
    expect(hmacSigner({ secret: "secret" }).phase).toBe("FORMAT");
    expect(withCrypto().phase).toBe("FORMAT");
  });

  it("encodes standard Base64 with padding and binary view boundaries", () => {
    for (let length = 0; length <= 257; length++) {
      const storage = Uint8Array.from({ length: length + 2 }, (_, index) => index % 256);
      const view = storage.subarray(1, length + 1);
      const expected = btoa(Array.from(view, (byte) => String.fromCharCode(byte)).join(""));
      expect(bytesToBase64(view)).toBe(expected);
      // Shadow the native API without mutating a runtime-global prototype.
      Object.defineProperty(view, "toBase64", { value: undefined });
      expect(bytesToBase64(view)).toBe(expected);
    }
  });

  it("encodes supported bodies and respects binary view boundaries", () => {
    const bytes = new Uint8Array([0, 104, 105, 0]);
    expect(bodyToBytes(bytes.subarray(1, 3))).toEqual(new Uint8Array([104, 105]));
    expect(bodyToBytes(undefined)).toEqual(new Uint8Array());
    expect(new TextDecoder().decode(bodyToBytes({ nested: [null, true, 1] }))).toBe(
      '{"nested":[null,true,1]}',
    );
    const shared = { value: 1 };
    expect(() => bodyToBytes([shared, shared])).not.toThrow();
  });

  it("rejects unsupported runtime body values instead of hashing misleading JSON", async () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    const bodies: unknown[] = [
      new FormData(),
      new Blob(["hello"]),
      new URLSearchParams("a=1"),
      new Date(),
      { nested: new Blob() },
      { value: undefined },
      { toJSON: () => "different" },
      [undefined],
      Number.NaN,
      circular,
    ];
    for (const body of bodies) {
      expect(() => bodyToBytes(body as never)).toThrow("Unsupported crypto body");
      await expect(
        withCrypto().onRequest!({
          protocol: "rest",
          input: { ...request, body },
        }),
      ).rejects.toThrow("Unsupported crypto body");
      await expect(
        hmacSigner({ secret: "secret" }).onRequest!({
          protocol: "rest",
          input: { ...request, body: body as never },
        }),
      ).rejects.toThrow("Unsupported crypto body");
    }
  });

  it("keeps custom digest headers and skips absent bodies", async () => {
    const plugin = contentDigest({ headerName: "x-body-digest" });
    const result = await plugin.onRequest!({ protocol: "rest", input: request });
    const headers = new Headers(pluginInput(result).headers);
    expect(headers.get("x-body-digest")).toMatch(/^sha-384=:/);
    expect(headers.has("content-digest")).toBe(false);
    const empty = { protocol: "rest", input: { url: request.url, method: "GET" } };
    expect(await plugin.onRequest!(empty)).toBe(empty);
  });

  it("forwards digest-only output without an extra async continuation", async () => {
    const input = { protocol: "rest", input: { ...request, body: "hello" } };
    const direct = contentDigest().onRequest!(input);
    const combined = withCrypto().onRequest!(input);

    expect(combined).toBeInstanceOf(Promise);
    expect(await combined).toEqual(await direct);
    expect(new Headers(pluginInput(await combined).headers).get("content-digest")).toBe(
      "sha-384=:WeF0h3dEjGnea4ANejO7+5/xtGPkQ1TDVTvNucZm+pASWjx5+QOXvfX2oT3oKGhP:",
    );
    expect(pluginInput(await combined)).not.toBe(input.input);
  });

  it("digests fresh body bytes on every digest-only request", async () => {
    const plugin = withCrypto();
    const body = new Uint8Array([104, 101, 108, 108, 111]);
    const input = { protocol: "rest", input: { ...request, body } };
    const first = await plugin.onRequest!(input);
    body[0] = 72;
    const second = await plugin.onRequest!(input);
    expect(new Headers(pluginInput(first).headers).get("content-digest")).toBe(
      "sha-384=:WeF0h3dEjGnea4ANejO7+5/xtGPkQ1TDVTvNucZm+pASWjx5+QOXvfX2oT3oKGhP:",
    );
    const expected = bytesToBase64(new Uint8Array(await crypto.subtle.digest("SHA-384", body)));
    expect(new Headers(pluginInput(second).headers).get("content-digest")).toBe(
      `sha-384=:${expected}:`,
    );
    expect(input.input.headers.has("content-digest")).toBe(false);
  });

  it("does not start HMAC before the digest completes", async () => {
    const realDigest = crypto.subtle.digest.bind(crypto.subtle);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const digest = vi.spyOn(crypto.subtle, "digest").mockImplementation(async (algorithm, data) => {
      await gate;
      return realDigest(algorithm, data);
    });
    const importKey = vi.spyOn(crypto.subtle, "importKey");
    try {
      const result = withCrypto({ hmac: { secret: "secret", includeHeaders: ["content-digest"] } })
        .onRequest!({ protocol: "rest", input: request });
      expect(digest).toHaveBeenCalledTimes(1);
      expect(importKey).not.toHaveBeenCalled();
      release();
      const signed = pluginInput(await result);
      const headers = new Headers(signed.headers);
      expect(importKey).toHaveBeenCalledTimes(1);
      await expect(
        verifyHmac(signed, {
          secret: "secret",
          timestamp: headers.get("x-timestamp")!,
          signature: headers.get("x-signature")!,
          includeHeaders: ["content-digest"],
        }),
      ).resolves.toBe(true);
    } finally {
      release();
      digest.mockRestore();
      importKey.mockRestore();
    }
  });

  it.each([false, true])(
    "preserves WebCrypto rejection without starting HMAC (enabled: %s)",
    async (hmac) => {
      const failure = new Error("WebCrypto digest failed");
      const digest = vi.spyOn(crypto.subtle, "digest").mockRejectedValue(failure);
      const importKey = vi.spyOn(crypto.subtle, "importKey");
      try {
        const result = withCrypto(hmac ? { hmac: { secret: "secret" } } : {}).onRequest!({
          protocol: "rest",
          input: request,
        });
        expect(result).toBeInstanceOf(Promise);
        await expect(result).rejects.toBe(failure);
        expect(importKey).not.toHaveBeenCalled();
      } finally {
        digest.mockRestore();
        importKey.mockRestore();
      }
    },
  );

  it("keeps HMAC failures as rejected results when digest is disabled", async () => {
    const failure = new Error("WebCrypto import failed");
    const importKey = vi.spyOn(crypto.subtle, "importKey").mockRejectedValue(failure);
    try {
      await expect(
        withCrypto({ digest: false, hmac: { secret: "secret" } }).onRequest!({
          protocol: "rest",
          input: request,
        }),
      ).rejects.toBe(failure);
    } finally {
      importKey.mockRestore();
    }
  });

  it("keeps digest-only errors as rejected results", async () => {
    const invalid = {
      protocol: "rest",
      input: { ...request, body: new Blob(["unsupported"]) },
    };
    let result: ReturnType<NonNullable<ReturnType<typeof withCrypto>["onRequest"]>>;

    expect(() => {
      result = withCrypto().onRequest!(invalid as never);
    }).not.toThrow();
    await expect(result!).rejects.toThrow("Unsupported crypto body");
  });

  it.each(["webrtc", "grpc", "http", "custom"])(
    "leaves %s requests untouched when HMAC is disabled",
    async (protocol) => {
      const input = { protocol, input: "payload" };
      expect(withCrypto().onRequest!(input as never)).toBe(input);
    },
  );

  it("uses digest-only defaults, permits disabling crypto, and skips non-HTTP inputs", async () => {
    const plugin = withCrypto();
    for (let index = 0; index < 2; index++) {
      const result = await plugin.onRequest!({ protocol: "rest", input: request });
      const headers = new Headers(pluginInput(result).headers);
      expect(headers.has("content-digest")).toBe(true);
      expect(headers.has("x-signature")).toBe(false);
    }
    const input = { protocol: "rest", input: request };
    expect(await withCrypto({ digest: false }).onRequest!(input)).toBe(input);
    const other = { protocol: "custom", input: "payload" };
    expect(await plugin.onRequest!(other)).toBe(other);
  });

  it("prefers explicit options over client configuration", async () => {
    const plugin = withCrypto({ digest: false });
    const context = { config: { crypto: { hmac: { secret: "secret" } } } };
    plugin.setup?.(context as never);
    const input = { protocol: "rest", input: request };
    expect(await plugin.onRequest!(input, context as never)).toBe(input);
  });
  it("creates a versioned canonical payload bound to origin, nonce and body bytes", () => {
    expect(
      buildCanonicalString({
        ...request,
        timestamp: "1700000000000",
        nonce: "nonce-1",
        includeHeaders: ["x-request-id", "content-type"],
      }),
    ).toBe(
      "hyperttp-hmac-v1\nPOST\nhttps://api.example.test:8443\n/v1/items?limit=10\n1700000000000\nnonce-1\neyJpZCI6MX0=\nx-request-id:request-1\ncontent-type:",
    );
  });

  it("rejects canonical signing when the request method is absent", () => {
    expect(() =>
      buildCanonicalString({
        url: request.url,
        method: "",
        timestamp: "1700000000000",
      }),
    ).toThrow("method");
  });

  it("calculates an RFC 9530-style digest for string and binary bodies", async () => {
    const plugin = contentDigest();
    const stringResult = await plugin.onRequest!({
      protocol: "rest",
      input: { ...request, body: "hello" },
    });
    const binaryResult = await plugin.onRequest!({
      protocol: "rest",
      input: { ...request, body: new Uint8Array([104, 101, 108, 108, 111]) },
    });

    const expected = "sha-384=:WeF0h3dEjGnea4ANejO7+5/xtGPkQ1TDVTvNucZm+pASWjx5+QOXvfX2oT3oKGhP:";
    expect(new Headers(pluginInput(stringResult).headers).get("content-digest")).toBe(expected);
    expect(new Headers(pluginInput(binaryResult).headers).get("content-digest")).toBe(expected);
  });

  it("calculates a digest for an empty string body", async () => {
    const result = await contentDigest().onRequest!({
      protocol: "rest",
      input: { ...request, body: "" },
    });

    expect(new Headers(pluginInput(result).headers).get("content-digest")).toBe(
      "sha-384=:OLBgp1GsljhM2TJ+sbHjaiH9txEUvgdDTAzHv2P24donTt6/529l+9Ua0vFImLlb:",
    );
  });

  it("signs and verifies an intact request", async () => {
    const originalNow = Date.now;
    const originalUuid = crypto.randomUUID;
    Date.now = () => 1_700_000_000_000;
    crypto.randomUUID = () => testNonce;

    try {
      const signed = await createSignedRequest();
      const headers = new Headers(signed.headers);
      expect(headers.get("x-timestamp")).toBe("1700000000000");
      expect(headers.get("x-nonce")).toBe(testNonce);
      expect(
        await verifyHmac(signed, {
          secret: "secret",
          timestamp: headers.get("x-timestamp")!,
          nonce: headers.get("x-nonce")!,
          signature: headers.get("x-signature")!,
          includeHeaders: ["x-request-id"],
          now: 1_700_000_000_000,
        }),
      ).toBe(true);
    } finally {
      Date.now = originalNow;
      crypto.randomUUID = originalUuid;
    }
  });

  it("accepts uppercase hexadecimal signatures", async () => {
    const signed = await createSignedRequest();
    const headers = new Headers(signed.headers);
    await expect(
      verifyHmac(signed, {
        secret: "secret",
        timestamp: headers.get("x-timestamp")!,
        nonce: headers.get("x-nonce")!,
        signature: headers.get("x-signature")!.toUpperCase(),
        includeHeaders: ["x-request-id"],
      }),
    ).resolves.toBe(true);
  });

  it("rejects altered origin, nonce, body, signature and expired timestamp", async () => {
    const originalNow = Date.now;
    const originalUuid = crypto.randomUUID;
    Date.now = () => 1_700_000_000_000;
    crypto.randomUUID = () => testNonce;

    try {
      const signed = await createSignedRequest();
      const headers = new Headers(signed.headers);
      const options = {
        secret: "secret",
        timestamp: headers.get("x-timestamp")!,
        nonce: headers.get("x-nonce")!,
        signature: headers.get("x-signature")!,
        includeHeaders: ["x-request-id"],
        now: 1_700_000_000_000,
      };

      await expect(
        verifyHmac({ ...signed, url: "https://other.example.test/v1/items?limit=10" }, options),
      ).resolves.toBe(false);
      await expect(verifyHmac(signed, { ...options, nonce: "replaced-nonce" })).resolves.toBe(
        false,
      );
      await expect(verifyHmac({ ...signed, body: { id: 2 } }, options)).resolves.toBe(false);
      await expect(
        verifyHmac(signed, { ...options, signature: `${options.signature.slice(0, -2)}00` }),
      ).resolves.toBe(false);
      await expect(verifyHmac(signed, { ...options, now: 1_700_000_300_001 })).resolves.toBe(false);
    } finally {
      Date.now = originalNow;
      crypto.randomUUID = originalUuid;
    }
  });

  it("compares matching fixed-length hex values without accepting mismatches", () => {
    expect(timingSafeEqualHex("aabbcc", "aabbcc")).toBe(true);
    expect(timingSafeEqualHex("aabbcc", "aabbcd")).toBe(false);
    expect(timingSafeEqualHex("aabbcc", "aabbc")).toBe(false);
  });

  it("composes digest and HMAC using safe defaults", async () => {
    const originalNow = Date.now;
    const originalUuid = crypto.randomUUID;
    Date.now = () => 1_700_000_000_000;
    crypto.randomUUID = () => testNonce;

    try {
      const plugin = withCrypto({
        hmac: {
          secret: "secret",
          nonceHeaderName: "x-nonce",
          includeHeaders: ["content-digest"],
        },
      });
      const result = await plugin.onRequest!({ protocol: "rest", input: request });
      const headers = new Headers(pluginInput(result).headers);

      expect(headers.get("content-digest")).toBe(
        "sha-384=:6g7Z14jkojM34p0VXrqNsbK/5Gl3k5y03RVCMza0kcvn4BD5bE4PV1N8WnxQkxz9:",
      );
      expect(headers.get("x-signature")).not.toBeNull();
      await expect(
        verifyHmac(pluginInput(result), {
          secret: "secret",
          timestamp: headers.get("x-timestamp")!,
          nonce: headers.get("x-nonce")!,
          signature: headers.get("x-signature")!,
          includeHeaders: ["content-digest"],
          now: 1_700_000_000_000,
        }),
      ).resolves.toBe(true);
    } finally {
      Date.now = originalNow;
      crypto.randomUUID = originalUuid;
    }
  });

  it("verifies and atomically consumes a nonce exactly once", async () => {
    const originalNow = Date.now;
    const originalUuid = crypto.randomUUID;
    Date.now = () => 1_700_000_000_000;
    crypto.randomUUID = () => testNonce;

    try {
      const signed = await createSignedRequest();
      const usedNonces = new Set<string>();
      const nonceStore = {
        consume(nonce: string) {
          if (usedNonces.has(nonce)) return false;
          usedNonces.add(nonce);
          return true;
        },
      };
      const options = {
        secret: "secret",
        nonceStore,
        includeHeaders: ["x-request-id"],
        now: 1_700_000_000_000,
      };

      await expect(verifyIncomingRequest(signed, options)).resolves.toBe(true);
      await expect(verifyIncomingRequest(signed, options)).resolves.toBe(false);
    } finally {
      Date.now = originalNow;
      crypto.randomUUID = originalUuid;
    }
  });
});

it("uses crypto options from the HyperTTP client configuration", async () => {
  const originalNow = Date.now;
  const originalUuid = crypto.randomUUID;
  Date.now = () => 1_700_000_000_000;
  crypto.randomUUID = () => testNonce;

  try {
    const plugin = withCrypto();
    const context = {
      config: {
        crypto: {
          hmac: {
            secret: "secret",
            nonceHeaderName: "x-nonce",
            includeHeaders: ["content-digest"],
          },
        },
      },
    };
    await plugin.setup?.(context as never);
    const result = await plugin.onRequest!({ protocol: "rest", input: request }, context as never);
    const headers = new Headers(pluginInput(result).headers);

    expect(headers.get("content-digest")).not.toBeNull();
    expect(headers.get("x-signature")).not.toBeNull();
    expect(headers.get("x-nonce")).toBe(testNonce);
  } finally {
    Date.now = originalNow;
    crypto.randomUUID = originalUuid;
  }
});
