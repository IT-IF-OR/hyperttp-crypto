import type { CryptoBody } from "../types/index.js";
/**
 * @ru Кодирует точное представление тела, поддерживаемое криптографическими плагинами.
 * @en Encodes the exact body representation supported by crypto plugins.
 * @param body - A string, binary buffer/view, JSON value, or undefined for an empty body.
 * @returns Independent bytes: UTF-8 for strings/JSON, or a copy of the binary range.
 * @throws {TypeError} If the body contains unsupported values or circular references.
 */
export declare function bodyToBytes(body: CryptoBody | undefined): Uint8Array<ArrayBuffer>;
/**
 * @ru Проверяет JSON-тело и сериализует его без промежуточного UTF-8-буфера.
 * @en Validates and serializes a JSON body without an intermediate UTF-8 buffer.
 * @param body - A JSON value containing only finite numbers and plain objects or arrays.
 * @returns The JSON serialization.
 * @throws {TypeError} If validation fails; getter and serialization errors propagate.
 */
export declare function jsonBodyToString(body: unknown): string;
/**
 * @ru Кодирует байты в стандартную Base64-строку.
 * @en Encodes bytes as a standard Base64 string.
 * @param bytes - The byte range to encode.
 * @returns Standard Base64 with padding, not Base64url.
 */
export declare function bytesToBase64(bytes: Uint8Array): string;
/**
 * @ru Кодирует байты в hex-строку в нижнем регистре.
 * @en Encodes bytes as a lowercase hexadecimal string.
 * @param bytes - The byte range to encode.
 * @returns Two lowercase hexadecimal characters per byte.
 */
export declare function bytesToHex(bytes: Uint8Array): string;
/**
 * @ru Декодирует hex-строку в байты.
 * @en Decodes a hexadecimal string into bytes.
 * @param hex - An even-length hexadecimal string validated by the caller.
 * @returns Decoded bytes; this helper does not validate the input.
 */
export declare function hexToBytes(hex: string): Uint8Array;
//# sourceMappingURL=encoding.d.ts.map