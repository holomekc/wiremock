import { jsonPathSample, regexSample, sampleOf } from "./samples";

describe("samples", () => {
  const REGEXES = [
    "\\d+",
    "[A-Z]{3}-\\d{4,6}",
    "Bearer .+",
    "/orders/[^/]+/(items|notes)",
    "(?:a|b)c?",
    "(?<year>\\d{4})-x*",
    "https?://example\\.com(:\\d+)?/.*",
    "^[^@]+@[\\w.-]+$",
    "(?=.*\\d)[a-z0-9]{8,}",
    "a{0,3}b",
    "[\\]x]",
  ];

  REGEXES.forEach(regex =>
    it(`finds a text for ${regex}`, () => {
      expect(regexSample(regex)).toMatch(new RegExp(`^(?:${regex})$`));
    })
  );

  it("gives up instead of offering a wrong text", () => {
    ["(?!1)\\d", "(a", "(?i)abc", "(a)\\1b{2000}", "a)b", "["].forEach(regex =>
      expect(regexSample(regex)).toBeUndefined()
    );
  });

  it("has a value for a matcher", () => {
    expect(sampleOf({ equalTo: "x", caseInsensitive: true })).toBe("x");
    expect(sampleOf({ contains: "b" })).toBe("b");
    expect(sampleOf({ matches: "[a-c]" })).toBe("a");
    expect(sampleOf({ equalToJson: { a: 1 } })).toBe('{\n  "a": 1\n}');
    expect(sampleOf({ and: [{ contains: "b" }] })).toBeUndefined();
    expect(sampleOf("x")).toBeUndefined();
  });

  it("has a body for JSON paths", () => {
    expect(jsonPathSample(["$.a.b", "$['a'].c", "$.d-e"])).toEqual({ a: { b: "1", c: "1" }, "d-e": "1" });
    expect(jsonPathSample([{ expression: "$.name", contains: "Jane" }])).toEqual({ name: "Jane" });
    expect(jsonPathSample(["$[?(@.type == 'x')]", "$[?(@.count > 100)]", "$[?(@.min <= 2.5)]"])).toEqual({
      type: "x",
      count: 101,
      min: 2.5,
    });
    expect(jsonPathSample(["$.items[?(@.on == true)]", "$.items[?(@.tag.id)]"])).toEqual({
      items: [{ on: true }, { tag: { id: "1" } }],
    });
  });

  it("leaves out JSON paths it cannot read or that contradict", () => {
    expect(jsonPathSample(["$..a", "$.a", "$.a.b", { expression: 1 }])).toEqual({ a: "1" });
    expect(jsonPathSample(["$..a"])).toBeUndefined();
    expect(jsonPathSample([])).toBeUndefined();
  });
});
