import type { HmacVerificationOptions, HttpRequestInput } from "../types/index.js";
/**
 * @ru Проверяет HMAC-подпись запроса и допустимую давность timestamp; по умолчанию SHA-384.
 * @en Verifies an HMAC request signature and timestamp freshness; defaults to SHA-384.
 * @param request - Request whose canonical representation is verified.
 * @param options - Shared secret, signature, timestamp, and verification settings.
 * @returns Whether the signature matches and the timestamp is within the allowed clock window.
 * @throws {TypeError} If canonical request conversion fails. WebCrypto errors propagate.
 */
export declare function verifyHmac(request: HttpRequestInput, options: HmacVerificationOptions): Promise<boolean>;
//# sourceMappingURL=hmacVerifier.d.ts.map