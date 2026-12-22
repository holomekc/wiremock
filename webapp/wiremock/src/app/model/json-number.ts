// not in the types of TypeScript yet
const json = JSON as JSON & { rawJSON?: (text: string) => unknown };

/** A number that JavaScript would write in another way, e.g. 1.0 or 12345678901234567890. */
export class JsonNumber {
  constructor(private readonly source: string) {}

  toString(): string {
    return this.source;
  }

  toJSON(): unknown {
    return json.rawJSON!(this.source);
  }
}

const keepNumber = (_key: string, value: unknown, context?: { source: string }): unknown =>
  typeof value === "number" && context && context.source !== String(value) ? new JsonNumber(context.source) : value;

/** JSON.parse that keeps numbers as they are written. Older browsers cannot, there they are rounded. */
export const parseJson = (text: string): any => JSON.parse(text, json.rawJSON && keepNumber);
