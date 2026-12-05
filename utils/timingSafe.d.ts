/**
 * @ru Сравнивает равные по длине строки без раннего выхода; разные длины отклоняются сразу.
 * JIT-компиляция не позволяет гарантировать постоянное время выполнения JavaScript.
 * @en Compares equal-length strings without early loop exits; unequal lengths return immediately.
 * JavaScript JIT compilation prevents a constant-time execution guarantee.
 * @param a - First hexadecimal string; callers must validate and normalize it.
 * @param b - Second hexadecimal string in the same case.
 * @returns Whether both strings contain exactly the same code units.
 */
export declare function timingSafeEqualHex(a: string, b: string): boolean;
//# sourceMappingURL=timingSafe.d.ts.map