import type { HyperPlugin } from "@hyperttp/types";
import type { ContentDigestOptions, HttpRequestInput } from "../types/index.js";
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
export declare function contentDigest(options?: ContentDigestOptions): HyperPlugin<HttpRequestInput>;
//# sourceMappingURL=contentDigest.d.ts.map