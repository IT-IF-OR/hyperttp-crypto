import { afterEach, describe, expect, it, vi } from "vitest";
import { contentDigest } from "../src/plugins/contentDigest.js";
import type { ContentDigestOptions, HttpRequestInput } from "../src/types/index.js";
import { bytesToBase64 } from "../src/utils/encoding.js";

// Exercise the legacy WebCrypto path and its observable async/error ordering.
vi.mock("../src/utils/digest.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/utils/digest.js")>();
  return { ...actual, digestBase64: actual.createDigestBackend() };
});

const helloDigest = "sha-384=:WeF0h3dEjGnea4ANejO7+5/xtGPkQ1TDVTvNucZm+pASWjx5+QOXvfX2oT3oKGhP:";
const encoder = new TextEncoder();

function request(body: HttpRequestInput["body"] = "hello", headers?: HeadersInit) {
  return {
    protocol: "rest",
    input: { url: "https://example.test", method: "POST", body, headers },
  };
}

function output(result: unknown): HttpRequestInput {
  return (result as { input: HttpRequestInput }).input;
}

afterEach(() => vi.restoreAllMocks());

describe("contentDigest allocation regressions", () => {
  it("snapshots concurrent string digests independently", async () => {
    const plugin = contentDigest();
    const bodies = [
      "hello",
      "другой запрос",
      "😀".repeat(512),
      "я".repeat(1024),
      "x".repeat(1025),
      "",
    ];
    const expected = await Promise.all(
      bodies.map(
        async (body) =>
          `sha-384=:${bytesToBase64(new Uint8Array(await crypto.subtle.digest("SHA-384", encoder.encode(body))))}:`,
      ),
    );
    const results = await Promise.all(bodies.map((body) => plugin.onRequest!(request(body))));
    expect(
      results.map((result) => new Headers(output(result).headers).get("content-digest")),
    ).toEqual(expected);
  });

  it.each(["buffer", "typed array", "DataView"])(
    "passes fixed %s storage directly to real WebCrypto and snapshots before returning",
    async (kind) => {
      const storage = encoder.encode("!hello!");
      const body =
        kind === "buffer"
          ? storage.buffer.slice(1, 6)
          : kind === "DataView"
            ? new DataView(storage.buffer, 1, 5)
            : storage.subarray(1, 6);
      const buffer = body instanceof ArrayBuffer ? body : body.buffer;
      const realDigest = crypto.subtle.digest.bind(crypto.subtle);
      const digest = vi.spyOn(crypto.subtle, "digest").mockImplementation((algorithm, data) => {
        expect(ArrayBuffer.isView(data)).toBe(true);
        expect((data as Uint8Array).buffer).toBe(buffer);
        expect((data as Uint8Array).byteLength).toBe(5);
        return realDigest(algorithm, data);
      });
      const req = request(body);
      const pending = contentDigest().onRequest!(req);
      new Uint8Array(buffer).fill(120);
      const result = await pending;
      expect(digest).toHaveBeenCalledTimes(1);
      expect(new Headers(output(result).headers).get("content-digest")).toBe(helloDigest);
      expect(result).not.toBe(req);
      expect(output(result)).not.toBe(req.input);
      expect(req.input.headers).toBeUndefined();
    },
  );

  it.each(["shared", "resizable"])("copies %s view storage before WebCrypto", async (kind) => {
    const buffer =
      kind === "shared" ? new SharedArrayBuffer(7) : new ArrayBuffer(7, { maxByteLength: 14 });
    new Uint8Array(buffer).set(encoder.encode("!hello!"));
    const realDigest = crypto.subtle.digest.bind(crypto.subtle);
    vi.spyOn(crypto.subtle, "digest").mockImplementation((algorithm, data) => {
      expect((data as Uint8Array).buffer).not.toBe(buffer);
      expect((data as Uint8Array).buffer).toBeInstanceOf(ArrayBuffer);
      expect(((data as Uint8Array).buffer as ArrayBuffer).resizable).toBe(false);
      return realDigest(algorithm, data);
    });
    const result = await contentDigest().onRequest!(request(new DataView(buffer, 1, 5)));
    expect(new Headers(output(result).headers).get("content-digest")).toBe(helloDigest);
  });

  it("retains the resizable ArrayBuffer copy path", async () => {
    const buffer = new ArrayBuffer(5, { maxByteLength: 10 });
    new Uint8Array(buffer).set(encoder.encode("hello"));
    const result = await contentDigest().onRequest!(request(buffer));
    expect(new Headers(output(result).headers).get("content-digest")).toBe(helloDigest);
  });

  it("does not trust a shadowed resizable property on binary storage", async () => {
    const buffer = new ArrayBuffer(5, { maxByteLength: 10 });
    new Uint8Array(buffer).set(encoder.encode("hello"));
    Object.defineProperty(buffer, "resizable", { value: false });
    const realDigest = crypto.subtle.digest.bind(crypto.subtle);
    vi.spyOn(crypto.subtle, "digest").mockImplementation((algorithm, data) => {
      expect((data as Uint8Array).buffer).not.toBe(buffer);
      return realDigest(algorithm, data);
    });
    const result = await contentDigest().onRequest!(request(new Uint8Array(buffer)));
    expect(new Headers(output(result).headers).get("content-digest")).toBe(helloDigest);
  });

  it("hashes each invocation and returns independent headers and request objects", async () => {
    const body = encoder.encode("hello");
    const req = request(body, new Headers({ "x-original": "yes" }));
    const plugin = contentDigest();
    const digest = vi.spyOn(crypto.subtle, "digest");
    const first = await plugin.onRequest!(req);
    body[0] = 72;
    const second = await plugin.onRequest!(req);
    expect(digest).toHaveBeenCalledTimes(2);
    expect(new Headers(output(first).headers).get("content-digest")).toBe(helloDigest);
    expect(new Headers(output(second).headers).get("content-digest")).not.toBe(helloDigest);
    expect(first).not.toBe(second);
    expect(output(first)).not.toBe(output(second));
    expect(output(first).headers).not.toBe(output(second).headers);
    expect(new Headers(req.input.headers).has("content-digest")).toBe(false);
  });

  it.each<HeadersInit>([
    { "X-Original": "  yes  ", "X-Digest": "stale" },
    [
      ["X-Original", "yes"],
      ["X-Original", "again"],
      ["x-digest", "stale"],
    ],
    new Headers({ "X-Original": "yes", "X-Digest": "stale" }),
  ])("keeps Headers normalization and custom replacement semantics: %s", async (headers) => {
    const before = new Headers(headers);
    const expected = new Headers(headers);
    expected.set("X-Digest", helloDigest);
    const result = await contentDigest({ headerName: "X-Digest" }).onRequest!(
      request("hello", headers),
    );
    expect(output(result).headers).toBeInstanceOf(Headers);
    expect([...new Headers(output(result).headers)]).toEqual([...expected]);
    expect([...new Headers(headers)]).toEqual([...before]);
  });

  it("preserves native Headers proxy access order", async () => {
    const events: string[] = [];
    const source = new Proxy(
      { "x-original": "yes" },
      {
        getPrototypeOf(target) {
          events.push("prototype");
          return Reflect.getPrototypeOf(target);
        },
        has(target, key) {
          events.push(`has:${String(key)}`);
          return Reflect.has(target, key);
        },
        get(target, key, receiver) {
          events.push(`get:${String(key)}`);
          return Reflect.get(target, key, receiver);
        },
        ownKeys(target) {
          events.push("keys");
          return Reflect.ownKeys(target);
        },
        getOwnPropertyDescriptor(target, key) {
          events.push(`descriptor:${String(key)}`);
          return Reflect.getOwnPropertyDescriptor(target, key);
        },
      },
    );
    const expected = new Headers(source);
    expected.set("content-digest", helloDigest);
    const nativeEvents = events.slice();
    events.length = 0;
    const result = await contentDigest().onRequest!(request("hello", source));
    expect(events).toEqual(nativeEvents);
    expect([...new Headers(output(result).headers)]).toEqual([...expected]);
  });

  it("preserves native record coercion, accessors, casing and enumerability", async () => {
    let reads = 0;
    const source = Object.assign(Object.create(null), { Foo: "first", foo: "second", count: 42 });
    Object.defineProperty(source, "x-hidden", { value: "hidden" });
    Object.defineProperty(source, "x-accessor", {
      enumerable: true,
      get() {
        reads++;
        return "  trimmed  ";
      },
    });
    const expected = new Headers(source);
    expected.set("content-digest", helloDigest);
    const nativeReads = reads;
    reads = 0;
    const result = await contentDigest().onRequest!(request("hello", source));
    expect(reads).toBe(nativeReads);
    expect([...new Headers(output(result).headers)]).toEqual([...expected]);
    expect(source["content-digest"]).toBeUndefined();
  });

  it("reads live options and headers in the original order across the await boundary", async () => {
    const events: string[] = [];
    let algorithm: ContentDigestOptions["algorithm"] = "SHA-384";
    let headerName = "x-before";
    const options: ContentDigestOptions = {
      get algorithm() {
        events.push("algorithm");
        return algorithm;
      },
      get headerName() {
        events.push("headerName");
        return headerName;
      },
    };
    const plugin = contentDigest(options);
    expect(events).toEqual([]);
    const req = request();
    Object.defineProperty(req.input, "body", {
      enumerable: true,
      get() {
        events.push("body");
        return "hello";
      },
    });
    let headers: HeadersInit = { "x-before": "original" };
    Object.defineProperty(req.input, "headers", {
      enumerable: true,
      get() {
        events.push("headers");
        return headers;
      },
    });
    const realDigest = crypto.subtle.digest.bind(crypto.subtle);
    let release!: (value: ArrayBuffer) => void;
    const gate = new Promise<ArrayBuffer>((resolve) => {
      release = resolve;
    });
    vi.spyOn(crypto.subtle, "digest").mockImplementation((name, data) => {
      events.push("digest");
      void realDigest(name, data).then(release);
      return gate;
    });
    const pending = plugin.onRequest!(req);
    expect(events).toEqual(["body", "body", "algorithm", "body", "digest"]);
    algorithm = "SHA-512";
    headerName = "X-After";
    headers = { "x-live": "yes" };
    const result = await pending;
    expect(events).toEqual([
      "body",
      "body",
      "algorithm",
      "body",
      "digest",
      "headers",
      "headerName",
      "body",
      "headers",
    ]);
    expect(new Headers(output(result).headers).get("x-after")).toBe(helloDigest);
    expect(new Headers(output(result).headers).get("x-live")).toBe("yes");
    expect(new Headers(output(result).headers).has("x-before")).toBe(false);
    vi.restoreAllMocks();
    const next = await plugin.onRequest!(request());
    const expected = bytesToBase64(
      new Uint8Array(await realDigest("SHA-512", encoder.encode("hello"))),
    );
    expect(new Headers(output(next).headers).get("x-after")).toBe(`sha-512=:${expected}:`);
  });

  it.each([
    () => request(new Blob(["unsupported"]) as never),
    () => request("hello", { "invalid header": "value" }),
    () => request("hello", { "x-invalid": "line\nbreak" }),
    () => request("hello", [["only-one-item"]] as never),
  ])("keeps body and Headers validation errors asynchronous", async (makeRequest) => {
    let pending: unknown;
    expect(() => {
      pending = contentDigest().onRequest!(makeRequest());
    }).not.toThrow();
    expect(pending).toBeInstanceOf(Promise);
    await expect(pending).rejects.toBeInstanceOf(TypeError);
  });

  it("rejects invalid custom header names after validating the supplied headers", async () => {
    const events: string[] = [];
    const plugin = contentDigest({
      get headerName() {
        events.push("headerName");
        return "invalid name";
      },
    });
    await expect(
      plugin.onRequest!(request("hello", { "invalid input name": "value" })),
    ).rejects.toBeInstanceOf(TypeError);
    expect(events).toEqual([]);
    await expect(plugin.onRequest!(request())).rejects.toBeInstanceOf(TypeError);
    expect(events).toEqual(["headerName"]);
  });

  it("preserves WebCrypto failures without reading headers or headerName", async () => {
    const failure = new Error("digest failed");
    vi.spyOn(crypto.subtle, "digest").mockRejectedValue(failure);
    const headerName = vi.fn(() => "content-digest");
    const headers = vi.fn(() => undefined);
    const req = request();
    Object.defineProperty(req.input, "headers", { get: headers });
    const pending = contentDigest({
      get headerName() {
        return headerName();
      },
    }).onRequest!(req);
    expect(pending).toBeInstanceOf(Promise);
    await expect(pending).rejects.toBe(failure);
    expect(headerName).not.toHaveBeenCalled();
    expect(headers).not.toHaveBeenCalled();
  });
});
