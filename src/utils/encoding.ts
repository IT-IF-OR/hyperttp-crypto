import type { CryptoBody } from "../types/index.js";

const encoder = new TextEncoder();

/**
 * @ru Проверяет, что значение можно сериализовать как поддерживаемое JSON-тело без потери смысла.
 * @en Checks whether a value can be serialized as a supported JSON body without semantic loss.
 * @param value - Candidate JSON value.
 * @param ancestors - Objects on the current recursion path.
 * @returns Whether the value is a finite primitive, plain object, or array without cycles.
 */
function isJsonValue(value: unknown, ancestors: object[]): boolean {
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value !== "object" || ancestors.includes(value)) return false;

  const prototype = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && prototype !== Object.prototype && prototype !== null) return false;
  if ("toJSON" in value) return false;

  ancestors.push(value);
  // Snapshot children before visiting them, retaining getter/iterator ordering.
  const children = Array.isArray(value) ? Array.from(value) : Object.values(value);
  let valid = true;
  for (const child of children) {
    if (!isJsonValue(child, ancestors)) {
      valid = false;
      break;
    }
  }
  ancestors.pop();
  return valid;
}

/**
 * @ru Кодирует точное представление тела, поддерживаемое криптографическими плагинами.
 * @en Encodes the exact body representation supported by crypto plugins.
 * @param body - A string, binary buffer/view, JSON value, or undefined for an empty body.
 * @returns Independent bytes: UTF-8 for strings/JSON, or a copy of the binary range.
 * @throws {TypeError} If the body contains unsupported values or circular references.
 */
export function bodyToBytes(body: CryptoBody | undefined): Uint8Array<ArrayBuffer> {
  if (body === undefined) return new Uint8Array();
  if (typeof body === "string") return encoder.encode(body);
  if (body instanceof ArrayBuffer) return new Uint8Array(body.slice(0));
  if (ArrayBuffer.isView(body)) {
    return Uint8Array.from(new Uint8Array(body.buffer, body.byteOffset, body.byteLength));
  }

  return encoder.encode(jsonBodyToString(body));
}

/**
 * @ru Проверяет JSON-тело и сериализует его без промежуточного UTF-8-буфера.
 * @en Validates and serializes a JSON body without an intermediate UTF-8 buffer.
 * @param body - A JSON value containing only finite numbers and plain objects or arrays.
 * @returns The JSON serialization.
 * @throws {TypeError} If validation fails; getter and serialization errors propagate.
 */
export function jsonBodyToString(body: unknown): string {
  if (!isJsonValue(body, [])) {
    throw new TypeError("Unsupported crypto body: expected a string, binary data, or a JSON value");
  }
  return JSON.stringify(body) ?? "";
}

/**
 * @ru Кодирует байты в стандартную Base64-строку.
 * @en Encodes bytes as a standard Base64 string.
 * @param bytes - The byte range to encode.
 * @returns Standard Base64 with padding, not Base64url.
 */
export function bytesToBase64(bytes: Uint8Array): string {
  // Keep the binary-string fallback for runtimes predating the standard byte API.
  const nativeEncode = (bytes as Uint8Array & { toBase64?: () => string }).toBase64;
  if (typeof nativeEncode === "function") return nativeEncode.call(bytes);

  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/**
 * @ru Кодирует байты в hex-строку в нижнем регистре.
 * @en Encodes bytes as a lowercase hexadecimal string.
 * @param bytes - The byte range to encode.
 * @returns Two lowercase hexadecimal characters per byte.
 */
export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * @ru Декодирует hex-строку в байты.
 * @en Decodes a hexadecimal string into bytes.
 * @param hex - An even-length hexadecimal string validated by the caller.
 * @returns Decoded bytes; this helper does not validate the input.
 */
export function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index++) {
    bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}
