import type { CanonicalOptions } from "../types/index.js";
export type { CanonicalOptions } from "../types/index.js";
/**
 * @ru Создаёт версионированную детерминированную HMAC-строку из точных байтов тела запроса.
 * @en Builds a versioned, deterministic HMAC payload from the exact request body bytes.
 * @param options - URL, method, body, timestamp, nonce, and ordered signed-header names.
 * @returns A newline-delimited hyperttp-hmac-v1 payload with a Base64-encoded body.
 * @throws {TypeError} If required fields, URL, headers, or body cannot be converted.
 */
export declare function buildCanonicalString(options: CanonicalOptions): string;
//# sourceMappingURL=canonical.d.ts.map