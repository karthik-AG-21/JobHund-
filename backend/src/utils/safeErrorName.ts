const safeName = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;

export function safeErrorName(error: unknown): string {
  const name = error instanceof Error ? error.name : "";
  return safeName.test(name) ? name : "UnknownError";
}
