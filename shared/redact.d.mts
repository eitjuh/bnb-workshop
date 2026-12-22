export const ROOT: string;
export const SECRET_NAME: RegExp;
export function readDotEnv(): Record<string, string>;
export function createRedactor(options?: { keep?: string[] }): (text: string) => string;
export function protectProcessOutput(redact: (text: string) => string): void;
