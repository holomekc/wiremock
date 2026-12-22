import { JsonNumber, parseJson, sameNumber } from "./json-number";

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

describe("sameNumber", () => {
  const same = (a: string, b: string) => sameNumber(parseJson(a), parseJson(b));

  it("tells large and long numbers apart", () => {
    expect(same("12345678901234567890", "12345678901234567891")).toBeFalse();
    expect(same("0.12345678901234567890", "0.12345678901234567891")).toBeFalse();
    expect(same("12345678901234567890", "12345678901234567890")).toBeTrue();
    expect(same("-1", "1")).toBeFalse();
  });

  it("compares the value, not the way it is written", () => {
    for (const [a, b] of [
      ["1.0", "1"],
      ["1e3", "1000"],
      ["1.50E-2", "0.015"],
      ["1e21", "1000000000000000000000"],
      ["1e-7", "0.0000001"],
      ["-0", "0.00"],
    ]) {
      expect(same(a, b)).withContext(`${a} ${b}`).toBeTrue();
    }
  });

  it("is only for numbers", () => {
    expect(sameNumber("1", 1)).toBeFalse();
    expect(sameNumber(null, 0)).toBeFalse();
  });
});
