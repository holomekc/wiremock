import { getOption, setOption, StubOptions } from "./stub-options";

const OPTIONS: [keyof StubOptions, any, any, any][] = [
  ["method", "GET", "PUT", { request: { method: "PUT" } }],
  ["name", "a", "b", { name: "b" }],
  ["priority", 1, 5, { priority: 5 }],
  ["persistent", true, true, { persistent: true }],
  ["scenarioName", "a", "b", { scenarioName: "b" }],
  ["requiredScenarioState", "a", "b", { requiredScenarioState: "b" }],
  ["newScenarioState", "a", "b", { newScenarioState: "b" }],
  ["folder", "/a", "/b", { metadata: { "wiremock-gui": { folder: "/b" } } }],
  ["comment", "a", "b\nc", { metadata: { "wiremock-gui": { comment: "b\nc" } } }],
  ["status", 200, 404, { response: { status: 404 } }],
  ["bodyFileName", "a", "b", { response: { bodyFileName: "b" } }],
  ["fixedDelayMilliseconds", 1, 0, { response: { fixedDelayMilliseconds: 0 } }],
  ["proxyBaseUrl", "a", "b", { response: { proxyBaseUrl: "b" } }],
  ["proxyUrlPrefixToRemove", "a", "b", { response: { proxyUrlPrefixToRemove: "b" } }],
];

describe("stub options", () => {
  for (const [key, first, second, expected] of OPTIONS) {
    it("adds, changes and removes without leftovers: " + key, () => {
      const stub: any = {};

      expect(getOption(stub, key)).toBeUndefined();
      expect(setOption(stub, key, first)).toBeTrue();
      expect(getOption(stub, key)).toBe(first);
      expect(setOption(stub, key, second)).toBeTrue();
      expect(stub).toEqual(expected);
      expect(setOption(stub, key, undefined)).toBeTrue();
      expect(stub).toEqual({});
    });
  }

  it("keeps parents and neighbours that were already there", () => {
    const stub: any = { response: {}, metadata: { "wiremock-gui": {}, other: 1 } };

    setOption(stub, "status", 200);
    setOption(stub, "comment", "a");
    setOption(stub, "status", undefined);
    setOption(stub, "comment", undefined);
    expect(stub).toEqual({ response: {}, metadata: { "wiremock-gui": {}, other: 1 } });
  });

  it("removes only the created part of the parents", () => {
    const stub: any = { metadata: {} };

    setOption(stub, "folder", "/a");
    setOption(stub, "comment", "a");
    setOption(stub, "folder", undefined);
    expect(stub).toEqual({ metadata: { "wiremock-gui": { comment: "a" } } });
    setOption(stub, "comment", undefined);
    expect(stub).toEqual({ metadata: {} });
  });

  it("changes a value without moving it", () => {
    const stub: any = { x: 1, name: "a", y: 2 };
    setOption(stub, "name", "b");

    expect(JSON.stringify(stub)).toBe('{"x":1,"name":"b","y":2}');
  });

  it("unsets fields that are always shown when they are blank", () => {
    for (const key of ["method", "name", "folder", "requiredScenarioState", "newScenarioState"] as const) {
      const stub: any = {};
      setOption(stub, key, "a");
      setOption(stub, key, "");
      expect(stub).withContext(key).toEqual({});
    }
  });

  it("keeps an added option that is still blank", () => {
    const stub: any = {};
    setOption(stub, "comment", "");
    setOption(stub, "scenarioName", "");

    expect(stub).toEqual({ scenarioName: "", metadata: { "wiremock-gui": { comment: "" } } });
  });

  it("removes the states with the scenario", () => {
    const stub: any = { scenarioName: "a", requiredScenarioState: "b", newScenarioState: "c", name: "d" };
    setOption(stub, "scenarioName", undefined);

    expect(stub).toEqual({ name: "d" });
  });

  it("removes the key when persistent is switched off but keeps a loaded false", () => {
    const on: any = { persistent: true };
    setOption(on, "persistent", false);
    expect(on).toEqual({});

    const off: any = { persistent: false };
    setOption(off, "persistent", false);
    expect(off).toEqual({ persistent: false });
  });

  it("refuses values of the wrong type", () => {
    const stub: any = { priority: 1 };

    for (const value of [NaN, Infinity, 1.5, "2", null] as any[]) {
      expect(setOption(stub, "priority", value))
        .withContext(String(value))
        .toBeFalse();
    }
    expect(stub).toEqual({ priority: 1 });
  });

  it("does not show a value of another type", () => {
    expect(getOption({ name: null }, "name")).toBeUndefined();
    expect(getOption({ priority: "high" }, "priority")).toBeUndefined();
  });

  it("does not overwrite parents of another type", () => {
    const stub: any = { response: "x", metadata: { "wiremock-gui": [] } };

    expect(setOption(stub, "status", 200)).toBeFalse();
    expect(setOption(stub, "folder", "/a")).toBeFalse();
    expect(setOption(stub, "status", undefined)).toBeTrue();
    expect(stub).toEqual({ response: "x", metadata: { "wiremock-gui": [] } });
  });
});
