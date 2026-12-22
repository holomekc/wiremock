import { JsonNumber, parseJson } from "./json-number";

const TEXT = '{"id":12345678901234567890,"list":[1.0,1.10,1e3,-0],"n":0.1,"text":"1.0","none":null}';

describe("parseJson", () => {
  it("keeps every number as it is written", () => {
    expect(JSON.stringify(parseJson(TEXT))).toBe(TEXT);
    expect(JSON.stringify(parseJson("1.0"))).toBe("1.0");
  });

  it("only wraps numbers JavaScript would write in another way", () => {
    const { id, list, n } = parseJson(TEXT);

    expect(id).toBeInstanceOf(JsonNumber);
    expect(`${id} ${list[0]}`).toBe("12345678901234567890 1.0");
    expect(n).toBe(0.1);
  });

  it("refuses invalid JSON", () => {
    expect(() => parseJson('{"a":01}')).toThrowError(SyntaxError);
  });

  it("reads numbers like JSON.parse in a browser that cannot keep them", () => {
    const rawJSON = Object.getOwnPropertyDescriptor(JSON, "rawJSON")!;
    Object.defineProperty(JSON, "rawJSON", { value: undefined, configurable: true });
    try {
      expect(parseJson('{"a":1.0}')).toEqual({ a: 1 });
    } finally {
      Object.defineProperty(JSON, "rawJSON", rawJSON);
    }
  });
});
