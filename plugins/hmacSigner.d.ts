import type { HyperPlugin } from "@hyperttp/types";
import type { HmacSignerOptions, HttpRequestInput } from "../types/index.js";
/**
 * @ru Подписывает канонический REST-запрос через HMAC; по умолчанию SHA-384.
 * Ключ импортируется лениво и переиспользуется экземпляром плагина.
 * @en Signs the canonical REST request using HMAC; defaults to SHA-384.
 * The key is imported lazily and reused by the plugin instance.
 *
 * @example
 * client.use(
 *   hmacSigner({
 *     secret: process.env.HMAC_SECRET!,
 *     nonceHeaderName: "x-nonce",
 *     includeHeaders: ["content-digest", "content-type"],
 *   }),
 * );
 *
 * @param options - HMAC secret, algorithm, and header configuration.
 * @returns A HyperTTP request-format plugin. Register after body and signed-header transformations.
 */
export declare function hmacSigner(options: HmacSignerOptions): HyperPlugin<HttpRequestInput>;
//# sourceMappingURL=hmacSigner.d.ts.map