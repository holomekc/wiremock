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

const isNumber = (value: unknown): boolean => typeof value === "number" || value instanceof JsonNumber;

/** Digits without zeros at either end, and the power of ten they are multiplied by. */
const normalise = (value: unknown): string => {
  const [, sign, integer, fraction = "", exponent = "0"] =
    /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(String(value)) ?? [];
  const digits = (integer + fraction).replace(/^0+/, "");
  const significant = digits.replace(/0+$/, "");
  const power = Number(exponent) - fraction.length + digits.length - significant.length;
  return significant ? `${sign}${significant}e${power}` : "0";
};

/** Whether two values of parseJson are the same number, however they are written: 1.0 is 1. */
export const sameNumber = (a: unknown, b: unknown): boolean =>
  isNumber(a) && isNumber(b) && normalise(a) === normalise(b);
