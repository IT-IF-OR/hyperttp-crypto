/**
 * @ru Поддерживаемые алгоритмы хеширования для Content-Digest и HMAC.
 * @en Supported hash algorithms for Content-Digest and HMAC.
 */
export type DigestAlgorithm = "SHA-256" | "SHA-384" | "SHA-512";
/**
 * @ru Настройки вычисления и заголовка HTTP Content-Digest.
 * @en HTTP Content-Digest calculation and header options.
 */
export interface ContentDigestOptions {
    /**
     * @ru Алгоритм хеширования для вычисления HTTP Content-Digest; по умолчанию SHA-384.
     * @en Hash algorithm used to calculate the HTTP Content-Digest value. Defaults to SHA-384.
     */
    algorithm?: DigestAlgorithm;
    /**
     * @ru Заголовок для структурированного значения digest; по умолчанию content-digest.
     * @en Header used for the structured digest value. Defaults to content-digest.
     */
    headerName?: string;
}
/**
 * @ru Настройки HMAC-подписи исходящего запроса.
 * @en Outgoing request HMAC signing options.
 */
export interface HmacSignerOptions {
    /**
     * @ru Секретный HMAC-ключ; строка кодируется в UTF-8.
     * @en Secret HMAC key, encoded as UTF-8 when supplied as a string.
     */
    secret: string | ArrayBuffer;
    /**
     * @ru Алгоритм HMAC для подписи и проверки; по умолчанию SHA-384.
     * @en HMAC algorithm for signing and verification. Defaults to SHA-384.
     */
    algorithm?: DigestAlgorithm;
    /**
     * @ru Заголовок HMAC-подписи в hex-формате; по умолчанию x-signature.
     * @en Header for the hex-encoded HMAC signature. Defaults to x-signature.
     */
    headerName?: string;
    /**
     * @ru Заголовок времени подписи в миллисекундах Unix; по умолчанию x-timestamp.
     * @en Header for the signing time in Unix milliseconds. Defaults to x-timestamp.
     */
    timestampHeaderName?: string;
    /**
     * @ru Заголовок генерируемого nonce; без настройки signer не добавляет nonce.
     * @en Header for the generated nonce. The signer omits nonce unless configured.
     */
    nonceHeaderName?: string;
    /**
     * @ru Заголовки, включаемые в подпись в переданном порядке.
     * @en Headers included in the signature in the provided order.
     */
    includeHeaders?: readonly string[];
}
/**
 * @ru Тело запроса в текстовом, бинарном или JSON-представлении.
 * @en Request body represented as text, binary data, or JSON.
 */
export type CryptoBody = string | ArrayBuffer | ArrayBufferView | JsonValue;
/**
 * @ru Примитивное JSON-значение.
 * @en A primitive JSON value.
 */
export type JsonPrimitive = boolean | number | string | null;
/**
 * @ru JSON-значение, включая вложенные массивы и объекты только для чтения.
 * @en A JSON value, including nested readonly arrays and objects.
 */
export type JsonValue = JsonPrimitive | readonly JsonValue[] | {
    readonly [key: string]: JsonValue;
};
/**
 * @ru Данные для построения канонической строки HMAC.
 * @en Input for building the canonical HMAC string.
 */
export interface CanonicalOptions {
    /**
     * @ru Абсолютный URL; в подпись входят origin, путь и строка запроса.
     * @en Absolute URL; its origin, path, and query string are signed.
     */
    url: string;
    /**
     * @ru HTTP-метод, приводимый к верхнему регистру при канонизации.
     * @en HTTP method, uppercased during canonicalization.
     */
    method: string;
    /**
     * @ru Тело для подписи; отсутствие тела соответствует пустым байтам.
     * @en Body to sign; an omitted body corresponds to empty bytes.
     */
    body?: CryptoBody;
    /**
     * @ru Строковое время подписи в миллисекундах Unix.
     * @en Signing time as a string of Unix milliseconds.
     */
    timestamp: string;
    /**
     * @ru Необязательный nonce, включаемый в подпись.
     * @en Optional nonce included in the signature.
     */
    nonce?: string;
    /**
     * @ru Заголовки запроса для выборочного включения в подпись.
     * @en Request headers available for selective inclusion in the signature.
     */
    headers?: HeadersInit;
    /**
     * @ru Имена подписываемых заголовков в переданном порядке; по умолчанию список пуст.
     * @en Header names to sign in the provided order. Defaults to an empty list.
     */
    includeHeaders?: readonly string[];
}
/**
 * @ru Данные HTTP-запроса, поддерживаемые криптографическими плагинами.
 * @en HTTP request data supported by the crypto plugins.
 */
export interface HttpRequestInput {
    /**
     * @ru Абсолютный URL запроса.
     * @en Absolute request URL.
     */
    url: string;
    /**
     * @ru HTTP-метод запроса.
     * @en Request HTTP method.
     */
    method: string;
    /**
     * @ru Необязательное тело для вычисления digest и HMAC.
     * @en Optional body used to calculate the digest and HMAC.
     */
    body?: CryptoBody;
    /**
     * @ru Заголовки запроса в формате Web API HeadersInit.
     * @en Request headers in Web API HeadersInit format.
     */
    headers?: HeadersInit;
}
/**
 * @ru Настройки проверки HMAC с явно переданными данными подписи.
 * @en HMAC verification options with explicitly supplied signature data.
 */
export interface HmacVerificationOptions extends HmacSignerOptions {
    /**
     * @ru Проверяемое время подписи в виде строки миллисекунд Unix.
     * @en Signing time to verify, expressed as a string of Unix milliseconds.
     */
    timestamp: string;
    /**
     * @ru Проверяемая HMAC-подпись в hex-формате.
     * @en Hex-encoded HMAC signature to verify.
     */
    signature: string;
    /**
     * @ru Nonce из подписанного запроса, если он использовался при подписи.
     * @en Nonce from the signed request, if one was used when signing.
     */
    nonce?: string;
    /**
     * @ru Допустимое отклонение timestamp от now в миллисекундах; по умолчанию 300000.
     * @en Allowed timestamp deviation from now in milliseconds. Defaults to 300000.
     */
    maxAgeMs?: number;
    /**
     * @ru Текущее время в миллисекундах Unix; по умолчанию Date.now().
     * @en Current time in Unix milliseconds. Defaults to Date.now().
     */
    now?: number;
}
/**
 * @ru Настройки объединённого плагина Content-Digest и HMAC.
 * @en Combined Content-Digest and HMAC plugin options.
 */
export interface WithCryptoOptions {
    /**
     * @ru Включает генерацию HTTP Content-Digest; по умолчанию включено.
     * @en Enables HTTP Content-Digest generation. Defaults to true.
     */
    digest?: false | ContentDigestOptions;
    /**
     * @ru Включает HMAC-подпись; при настройке требуется секрет.
     * @en Enables HMAC signing. A secret is required when configured.
     */
    hmac?: HmacSignerOptions;
}
/**
 * @ru Атомарное хранилище replay-защиты, реализуемое сервером-потребителем.
 * @en Atomic replay-protection storage implemented by the consuming server.
 */
export interface NonceStore {
    /**
     * @ru Сохраняет nonce на ttlMs и возвращает false, если он уже использован.
     * @en Records nonce for ttlMs and returns false if it has already been consumed.
     */
    consume(nonce: string, ttlMs: number): Promise<boolean> | boolean;
}
/**
 * @ru Настройки проверки входящего запроса по заголовкам с защитой от повторов.
 * @en Header-based incoming request verification options with replay protection.
 */
export interface IncomingHmacVerificationOptions {
    /**
     * @ru Секретный HMAC-ключ; строка кодируется в UTF-8.
     * @en Secret HMAC key, encoded as UTF-8 when supplied as a string.
     */
    secret: string | ArrayBuffer;
    /**
     * @ru Атомарное хранилище использованных nonce для защиты от повторов.
     * @en Atomic store of consumed nonces for replay protection.
     */
    nonceStore: NonceStore;
    /**
     * @ru Алгоритм проверки HMAC; по умолчанию SHA-384.
     * @en HMAC verification algorithm. Defaults to SHA-384.
     */
    algorithm?: DigestAlgorithm;
    /**
     * @ru Заголовок проверяемой HMAC-подписи; по умолчанию x-signature.
     * @en Header containing the HMAC signature to verify. Defaults to x-signature.
     */
    headerName?: string;
    /**
     * @ru Заголовок времени подписи в миллисекундах Unix; по умолчанию x-timestamp.
     * @en Header containing the signing time in Unix milliseconds. Defaults to x-timestamp.
     */
    timestampHeaderName?: string;
    /**
     * @ru Заголовок обязательного nonce для защиты от повторов; по умолчанию x-nonce.
     * @en Header containing the required replay-protection nonce. Defaults to x-nonce.
     */
    nonceHeaderName?: string;
    /**
     * @ru Имена подписанных заголовков в переданном порядке; по умолчанию список пуст.
     * @en Signed header names in the provided order. Defaults to an empty list.
     */
    includeHeaders?: readonly string[];
    /**
     * @ru Допустимое отклонение timestamp и TTL nonce в миллисекундах; по умолчанию 300000.
     * @en Allowed timestamp deviation and nonce TTL in milliseconds. Defaults to 300000.
     */
    maxAgeMs?: number;
    /**
     * @ru Текущее время в миллисекундах Unix; по умолчанию Date.now().
     * @en Current time in Unix milliseconds. Defaults to Date.now().
     */
    now?: number;
}
//# sourceMappingURL=index.d.ts.map