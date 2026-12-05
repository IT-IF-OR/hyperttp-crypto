# @hyperttp/crypto

[English](https://github.com/IT-IF-OR/hyperttp-crypto) · [Русский](https://github.com/IT-IF-OR/hyperttp-crypto/blob/main/lang/ru/README.md)

Криптографические плагины для [HyperTTP](https://github.com/dirold2/hyperttp): HTTP `Content-Digest`, HMAC-подпись запросов, проверка подписи и защита от повторного воспроизведения (replay).

## Возможности

- `contentDigest()` — формирует HTTP-заголовок `Content-Digest` по телу запроса.
- `hmacSigner()` — подписывает каноническое представление метода, origin, пути с query, тела, timestamp, nonce и выбранных заголовков.
- `withCrypto()` — единый HyperTTP-плагин, который сначала рассчитывает Digest, затем опционально создаёт HMAC-подпись.
- `verifyHmac()` — проверяет HMAC и давность timestamp на сервере.
- `verifyIncomingRequest()` — дополнительно атомарно использует nonce, предотвращая replay-атаки.

Поддерживаются `SHA-256`, `SHA-384` и `SHA-512`. Для Content-Digest основной путь — `node:crypto.hash()` (Node 20.12+/21.7+); в старых runtime без этого API используется `createHash()`, а при отсутствии `node:crypto` — WebCrypto. Выбор выполняется один раз при загрузке модуля через защищённый динамический импорт с top-level await. Для browser bundle нужен bundler с поддержкой этого формата и внешним optional-импортом Node; автоматическая совместимость сборки не гарантируется. HMAC по-прежнему использует WebCrypto. Строки и сериализованный после валидации JSON передаются нативному хешированию напрямую, без промежуточного буфера `TextEncoder`; WebCrypto-fallback кодирует их в UTF-8. Нативное хеширование синхронное и блокирует вызывающий поток на больших телах. Ошибки хеширования не вызывают повтор через другой backend.

## Установка

```bash
npm install @hyperttp/crypto @hyperttp/types
```

`@hyperttp/types ^0.5.8` является peer dependency; установите основной пакет HyperTTP, с которым работает приложение. В примерах `client` — уже настроенный клиент, а `request` — входящий Web `Request` внутри серверного обработчика. Регистрируйте плагин один раз; если клиент уже подключает crypto, настройте существующий экземпляр. `process.env.HMAC_SECRET!` показан для серверного Node-окружения: приложение должно проверить наличие непустого секрета либо получить его из защищённой конфигурации своего runtime.

## Быстрый старт

### Только проверка целостности тела

`withCrypto()` без аргументов добавляет `Content-Digest` с `SHA-384` для тела, отличного от null/undefined, но не добавляет HMAC: у подписи не может быть безопасного значения секрета по умолчанию. Это генерация заголовка, а не автоматическая проверка входящих или исходящих ответов. Digest без аутентифицированной подписи не подтверждает отправителя.

SHA-384 используется по умолчанию для Content-Digest, HMAC-подписи и проверки HMAC.
Это меняет digest и подписи по сравнению с прежним SHA-256. Для совместимости
явно задайте `algorithm: "SHA-256"` в настройках digest и HMAC; проверяющая сторона
должна использовать тот же алгоритм HMAC. Явный выбор SHA-256 и SHA-512 сохранён.

```ts
import { withCrypto } from "@hyperttp/crypto";

client.use(withCrypto());
```

### Digest и HMAC-подпись

Передавайте секрет из защищённой серверной конфигурации, а не из клиентского bundle.

```ts
import { withCrypto } from "@hyperttp/crypto";

client.use(
  withCrypto({
    hmac: {
      secret: process.env.HMAC_SECRET!,
      nonceHeaderName: "x-nonce",
      includeHeaders: ["content-digest", "content-type"],
    },
  }),
);
```

Плагин добавляет следующие заголовки по умолчанию:

| Заголовок        | Назначение                                        |
| ---------------- | ------------------------------------------------- |
| `content-digest` | Хеш тела в формате HTTP Content-Digest.           |
| `x-timestamp`    | Unix-время в миллисекундах, включённое в подпись. |
| `x-signature`    | HMAC в hex-формате.                               |
| `x-nonce`        | Случайный UUID, если указан `nonceHeaderName`.    |

Если включить `content-digest` в `includeHeaders`, HMAC защитит и значение Digest. Список и порядок `includeHeaders` должны совпадать у отправителя и проверяющей стороны.

`withCrypto()`, `contentDigest()` и `hmacSigner()` обрабатывают только запросы с `protocol: "rest"`. Остальные протоколы (включая WebRTC, gRPC и `http`) проходят без изменений, без подписи и генерации digest.

## Настройка

```ts
import { withCrypto } from "@hyperttp/crypto";

client.use(
  withCrypto({
    digest: {
      algorithm: "SHA-512",
      headerName: "content-digest",
    },
    hmac: {
      secret: process.env.HMAC_SECRET!,
      algorithm: "SHA-512",
      headerName: "x-signature",
      timestampHeaderName: "x-timestamp",
      nonceHeaderName: "x-nonce",
      includeHeaders: ["content-digest", "content-type"],
    },
  }),
);
```

Чтобы отключить Digest, задайте `digest: false`:

```ts
client.use(
  withCrypto({
    digest: false,
    hmac: { secret: process.env.HMAC_SECRET! },
  }),
);
```

Для отдельных плагинов используйте `contentDigest(options)` и `hmacSigner(options)`.

`withCrypto()` читает `context.config.crypto`; явный объект параметров имеет приоритет целиком, без слияния. По умолчанию digest включён, HMAC выключен. `includeHeaders` по умолчанию пуст. HMAC принимает строковый секрет (UTF-8) или `ArrayBuffer`; ключ signer импортируется лениво и переиспользуется экземпляром плагина. Если `nonceHeaderName` не задан, signer не генерирует nonce, тогда как `verifyIncomingRequest()` по умолчанию требует `x-nonce`.

Все криптоплагины запросов работают в фазе `FORMAT`. Регистрируйте их после преобразований тела и подписываемых заголовков; при раздельном использовании — сначала `contentDigest()`, затем `hmacSigner()`. После подписи эти данные менять нельзя. Реализация конвейера ядра отсутствует в этом пакете: порядок выполнения необходимо проверить в интеграции с HyperTTP.

**Время возврата:** если HMAC отключён, `withCrypto()` возвращает результат digest-хука напрямую. Поэтому REST-запрос с телом возвращает Promise digest-хука, который добавляет заголовок digest после границы `await`; пропущенные запросы (не-REST, некорректные crypto-данные или `digest: false`) теперь синхронно возвращают исходный запрос. Обрабатывайте результат хука как `Promise | value`, как определено в `@hyperttp/types`.

**Миграция:** заголовок по умолчанию изменён с `Digest` на `Content-Digest` (RFC 9530). Обновите чтение заголовка и `includeHeaders` до `content-digest` на обеих сторонах. `headerName` меняет только имя заголовка, но не формат структурированного значения.

## Проверка на сервере

### HMAC и давность запроса

Получите значения заголовков из входящего HTTP-запроса и передайте исходные URL, method, body и headers в `verifyHmac()`.

```ts
import { verifyHmac } from "@hyperttp/crypto";

const headers = new Headers(request.headers);
const valid = await verifyHmac(
  {
    url: request.url,
    method: request.method,
    body: await request.arrayBuffer(),
    headers,
  },
  {
    secret: process.env.HMAC_SECRET!,
    timestamp: headers.get("x-timestamp") ?? "",
    nonce: headers.get("x-nonce") ?? undefined,
    signature: headers.get("x-signature") ?? "",
    includeHeaders: ["content-digest", "content-type"],
    maxAgeMs: 5 * 60 * 1000,
  },
);

if (!valid) {
  return new Response("Unauthorized", { status: 401 });
}
```

`maxAgeMs` по умолчанию — `300_000` (5 минут). Проверка допускает прошлые и будущие timestamp в пределах этого отклонения от `now` (по умолчанию `Date.now()`). `verifyHmac()` сам не хранит nonce и не защищает от повторного использования подписи. Передавайте положительное конечное `maxAgeMs` и корректное `now`: эти параметры не валидируются как конфигурация.

Сохраняйте точные байты тела и публичный URL, подписанный клиентом, включая origin и query; за reverse proxy внутренний URL может отличаться. Примеры проверки — альтернативы для разных обработчиков: читайте тело `Request` один раз. Функции возвращают `Promise<boolean>`; ошибки преобразования URL/тела/заголовков, WebCrypto и хранилища nonce могут отклонить Promise, а не вернуть `false`.

### Защита от повторного воспроизведения

Для запросов с nonce используйте `verifyIncomingRequest()`. `NonceStore.consume()` обязан **атомарно** сохранить nonce и вернуть `false`, если nonce уже был использован. Проверка читает заголовки `x-signature`, `x-timestamp`, `x-nonce` (имена настраиваются), сначала проверяет HMAC и только затем вызывает `consume(nonce, maxAgeMs)`.

**Окно replay-защиты:** переданный `ttlMs` равен `maxAgeMs`, а не всему оставшемуся окну допустимости timestamp. Поскольку проверка допускает будущие timestamp, хранение ровно `ttlMs` может закончиться до истечения срока действия подписи. Храните nonce на всё окно допустимости — например, `2 * ttlMs` для текущего симметричного допуска часов — и используйте общее атомарное хранилище для всех проверяющих узлов. Пример предполагает Redis-клиент с API `set(key, value, { NX, PX })`; настройте namespace под область ключей/проверяющих узлов приложения.

```ts
import { verifyIncomingRequest } from "@hyperttp/crypto";
import type { NonceStore } from "@hyperttp/crypto";

const nonceStore: NonceStore = {
  async consume(nonce, ttlMs) {
    // Удерживаем nonce на всё симметричное окно допустимости timestamp.
    const result = await redis.set(`nonce:${nonce}`, "1", {
      NX: true,
      PX: 2 * ttlMs,
    });
    return result === "OK";
  },
};

const valid = await verifyIncomingRequest(
  {
    url: request.url,
    method: request.method,
    body: await request.arrayBuffer(),
    headers: request.headers,
  },
  {
    secret: process.env.HMAC_SECRET!,
    nonceStore,
    includeHeaders: ["content-digest", "content-type"],
    maxAgeMs: 5 * 60 * 1000,
  },
);

if (!valid) {
  return new Response("Unauthorized", { status: 401 });
}
```

Не реализуйте nonce-store через раздельные `has()` и `set()`: два конкурентных запроса смогут пройти проверку до записи nonce. Для распределённого приложения используйте атомарную операцию хранилища, например Redis `SET ... NX PX` или таблицу с уникальным ключом и TTL.

## Каноническая строка HMAC

`buildCanonicalString()` создаёт текст в следующем порядке:

```text
hyperttp-hmac-v1
<METHOD>
<ORIGIN>
<PATH_AND_QUERY>
<TIMESTAMP>
<NONCE>
<BASE64_EXACT_BODY_BYTES>
<SELECTED_HEADER_NAME>:<VALUE>
...
```

- Метод приводится к верхнему регистру.
- Origin и путь с query берутся из абсолютного URL.
- Имена выбранных заголовков приводятся к нижнему регистру.
- Порядок `includeHeaders` является частью протокола.
- `string`, `ArrayBuffer` и `ArrayBufferView` подписываются как переданные байты; JSON-значения сериализуются через `JSON.stringify()`.
- Отсутствующее тело HMAC — пустые байты; `null` подписывается как JSON `null`, хотя генерация Content-Digest пропускает null/undefined.

Для межъязыковых интеграций передавайте готовое строковое или бинарное тело. `JSON.stringify()` не является стандартом канонизации JSON между различными реализациями.

Неподдерживаемые тела (`FormData`, `Blob`, потоки, циклические объекты, значения вне JSON и объекты с `toJSON`) приводят к `TypeError`. Сначала сериализуйте их в точные байты отправляемого тела.

## Публичный API

```ts
export { contentDigest, hmacSigner, verifyHmac, verifyIncomingRequest, withCrypto };
export { bodyToBytes, buildCanonicalString, timingSafeEqualHex };
export type {
  CanonicalOptions,
  ContentDigestOptions,
  CryptoBody,
  DigestAlgorithm,
  HmacSignerOptions,
  HmacVerificationOptions,
  HttpRequestInput,
  IncomingHmacVerificationOptions,
  JsonPrimitive,
  JsonValue,
  NonceStore,
  WithCryptoOptions,
};
```

## Безопасность

- Никогда не передавайте HMAC-секрет в браузерный код, мобильный bundle или публичный репозиторий.
- Сравнивайте timestamp, используйте nonce и реализуйте атомарное `consume()` для всех запросов, где replay недопустим.
- Передавайте одинаковые алгоритм, имена заголовков и `includeHeaders` на клиенте и сервере.
- Подписывайте `content-digest` и критичные бизнес-заголовки через `includeHeaders`.
- Ротируйте секреты при подозрении на компрометацию.

## Тестирование

Установите dev-зависимости командой `bun install`. Browser provider закреплён на
`@vitest/browser-playwright@5.1.2`, точно совпадающей с установленной версией Vitest.
Если Chromium ещё не закеширован, установите его локальным Playwright CLI
(команда скачивает браузер):

```sh
node ./node_modules/playwright/cli.js install chromium
```

Запускайте команды из каталога этого пакета:

```sh
bun run test:node     # Node.js, локальный Vitest
bun run test:bun      # Vitest под Bun (--bun)
bun run test:deno     # Vitest под Deno с Node-совместимостью
bun run test:browser  # Общие тесты в настоящем headless Chromium через Playwright
bun run test:all      # Все четыре среды, остановка при первой ошибке
bun run typecheck
bun run lint
bun run format:check
```

`bun run test` не изменён. Deno использует существующий `node_modules`
(`--node-modules-dir=manual`) и полные разрешения (`-A`) для тестового runner;
ограниченный режим разрешений Deno не проверяется. Для браузерного запуска нужны
Node.js для тестового сервера и Chromium от Playwright с системными зависимостями.
Матрица проверена на Node.js 26.13.1, Bun 1.4.5, Deno 2.9.8 и Playwright 1.65.2;
это не подтверждает поддержку старых версий runtime или других браузеров.

Браузерный набор проверяет WebCrypto digest/HMAC и регрессии выделения памяти,
включая shared/resizable storage. Тестовый сервер отправляет COOP/COEP для
cross-origin isolation, необходимой `SharedArrayBuffer`; WebCrypto также требует
secure context (локальный тестовый сервер подходит). Только проверки нативного
backend `node:crypto` в `*.node.test.ts` исключены из браузерного набора.

## Лицензия

[MIT](../../LICENSE)
