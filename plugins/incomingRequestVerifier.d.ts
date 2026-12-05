import type { HttpRequestInput, IncomingHmacVerificationOptions } from "../types/index.js";
/**
 * @ru Проверяет HMAC и атомарно использует nonce для предотвращения повторного воспроизведения.
 * @en Verifies HMAC and atomically consumes a nonce to prevent replay.
 * @param request - Incoming request carrying signature, timestamp, and nonce headers.
 * @param options - Shared secret, atomic nonce store, and verification settings.
 * @returns Whether HMAC verification succeeds and the nonce is accepted by the store.
 * @throws Propagates header conversion, canonicalization, WebCrypto, and nonce-store errors.
 */
export declare function verifyIncomingRequest(request: HttpRequestInput, options: IncomingHmacVerificationOptions): Promise<boolean>;
//# sourceMappingURL=incomingRequestVerifier.d.ts.map