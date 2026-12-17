/** Stored codes are 10 characters; show them as two groups of 5 so they're easy to read out. */
export function displayCode(code: string): string {
  return code.length === 10 ? `${code.slice(0, 5)}-${code.slice(5)}` : code;
}
