import type { DigestAlgorithm } from "../types/index.js";
type NativeCrypto = Pick<typeof import("node:crypto"), "hash" | "createHash">;
type DigestInput = string | Uint8Array<ArrayBuffer>;
/**
 * @ru Создаёт SHA-2 backend: нативный hash/createHash либо WebCrypto при отсутствии адаптера.
 * Ошибки выбранного backend не вызывают повторного хеширования.
 * @en Creates a SHA-2 backend using native hash/createHash, or WebCrypto without an adapter.
 * Errors from the selected backend do not trigger a hashing retry.
 * @param native - Optional native hashing capabilities.
 * @returns A function returning a Base64 digest, synchronously or through a Promise.
 */
export declare function createDigestBackend(native?: Partial<NativeCrypto>): (algorithm: DigestAlgorithm, data: DigestInput) => string | Promise<string>;
/**
 * @ru Вычисляет Base64 digest через backend, выбранный один раз при загрузке модуля.
 * @en Computes a Base64 digest using the backend selected once at module initialization.
 */
export declare const digestBase64: (algorithm: DigestAlgorithm, data: DigestInput) => string | Promise<string>;
export {};
//# sourceMappingURL=digest.d.ts.map