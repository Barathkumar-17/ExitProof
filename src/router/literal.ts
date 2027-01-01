const unsafe = /[<>\b\f\n\r\t\0\u2028\u2029]/g;

/** A value written into `execute` code. It evaluates to exactly the same value and cannot close or break the code. */
export function literal(value: unknown): string {
  return JSON.stringify(value).replace(unsafe, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
}
