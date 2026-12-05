import type { HyperPlugin } from "@hyperttp/types";
import type { ContentDigestOptions, CryptoBody, HttpRequestInput } from "../types/index.js";
import { bodyToBytes, jsonBodyToString } from "../utils/encoding.js";
import { digestBase64 } from "../utils/digest.js";

const getResizable = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, "resizable")?.get;

/**
 * @ru Подготавливает тело для выбранного backend Content-Digest без лишнего UTF-8-копирования.
 * @en Prepares a body for the selected Content-Digest backend without unnecessary UTF-8 copies.
 * @param body - Supported request body, or undefined for an empty body.
 * @returns A string for native hashing or a stable byte view for binary input.
 * @throws {TypeError} If a JSON body contains unsupported values.
 */
function digestInput(body: CryptoBody | undefined): string | Uint8Array<ArrayBuffer> {
  if (typeof body === "string") return body;
  if (body instanceof ArrayBuffer && !getResizable?.call(body)) return new Uint8Array(body);
  if (ArrayBuffer.isView(body)) {
    const bytes = new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
    if (bytes.buffer instanceof ArrayBuffer && !getResizable?.call(bytes.buffer)) {
      return bytes as Uint8Array<ArrayBuffer>;
    }
    return Uint8Array.from(bytes);
  }
  return body instanceof ArrayBuffer || body === undefined
    ? bodyToBytes(body)
    : jsonBodyToString(body);
}

/**
 * @ru Создаёт REST-плагин Content-Digest с SHA-384 по умолчанию; null и undefined пропускаются.
 * @en Creates a REST Content-Digest plugin defaulting to SHA-384; null and undefined bodies are skipped.
 *
 * @example
 * client.use(contentDigest({ algorithm: "SHA-512" }));
 *
 * @param options - Digest algorithm and header configuration.
 * @returns A FORMAT-phase plugin that copies the request and headers when adding a digest.
 */
export function contentDigest(options: ContentDigestOptions = {}): HyperPlugin<HttpRequestInput> {
  return {
    name: "hyperttp-crypto-digest",
    phase: "FORMAT",

    async onRequest(req) {
      if (req.protocol !== "rest") return req;

      const input = req.input;
      if (input.body === undefined || input.body === null) return req;

      const algorithm = options.algorithm ?? "SHA-384";
      const body = input.body;
      const base64Hash = await digestBase64(algorithm, digestInput(body));

      const headers = new Headers(input.headers);
      headers.set(
        options.headerName ?? "content-digest",
        `${algorithm.toLowerCase()}=:${base64Hash}:`,
      );

      return {
        ...req,
        input: { ...input, headers },
      };
    },
  };
}
