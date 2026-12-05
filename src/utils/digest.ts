import type { DigestAlgorithm } from "../types/index.js";
import { bytesToBase64 } from "./encoding.js";

type NativeCrypto = Pick<typeof import("node:crypto"), "hash" | "createHash">;
type DigestInput = string | Uint8Array<ArrayBuffer>;
const encoder = new TextEncoder();

/**
 * @ru Создаёт SHA-2 backend: нативный hash/createHash либо WebCrypto при отсутствии адаптера.
 * Ошибки выбранного backend не вызывают повторного хеширования.
 * @en Creates a SHA-2 backend using native hash/createHash, or WebCrypto without an adapter.
 * Errors from the selected backend do not trigger a hashing retry.
 * @param native - Optional native hashing capabilities.
 * @returns A function returning a Base64 digest, synchronously or through a Promise.
 */
export function createDigestBackend(native?: Partial<NativeCrypto>) {
  return (algorithm: DigestAlgorithm, data: DigestInput): string | Promise<string> => {
    // Keep the supported set identical to the public WebCrypto-based contract.
    const name = algorithm.toUpperCase();
    if (name !== "SHA-256" && name !== "SHA-384" && name !== "SHA-512") {
      throw new DOMException("Unrecognized algorithm name", "NotSupportedError");
    }
    const nativeName = name === "SHA-256" ? "sha256" : name === "SHA-384" ? "sha384" : "sha512";
    if (typeof native?.hash === "function") return native.hash(nativeName, data, "base64");
    if (typeof native?.createHash === "function") {
      return native.createHash(nativeName).update(data).digest("base64");
    }
    const bytes = typeof data === "string" ? encoder.encode(data) : data;
    return crypto.subtle.digest(name, bytes).then((hash) => bytesToBase64(new Uint8Array(hash)));
  };
}

// Resolve once, outside request processing. Non-Node runtimes retain WebCrypto.
let native: Partial<NativeCrypto> | undefined;
try {
  native = await import("node:crypto");
} catch {
  // node:crypto is not available in browsers and some embedded runtimes.
}
/**
 * @ru Вычисляет Base64 digest через backend, выбранный один раз при загрузке модуля.
 * @en Computes a Base64 digest using the backend selected once at module initialization.
 */
export const digestBase64 = createDigestBackend(native);
