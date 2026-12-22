import {
  addRequestRow,
  getUrl,
  removeRequestRow,
  renameRequestRow,
  RequestRowKind,
  requestRows,
  setRequestOperator,
  setRequestValue,
  setUrlType,
  setUrlValue,
  URL_TYPES,
} from "./request-form";

const MAPS: [Exclude<RequestRowKind, "body" | "multipart">, string][] = [
  ["header", "headers"],
  ["query", "queryParameters"],
  ["cookie", "cookies"],
];

describe("request form", () => {
  it("lists all rows in order", () => {
    const rows = requestRows({
      request: {
        bodyPatterns: [{ matchesJsonPath: "$.a" }, { contains: "b" }],
        cookies: { C: { matches: "c.*" } },
        queryParameters: { q: { doesNotMatch: "x" } },
        headers: { Z: { equalTo: "1" }, A: { absent: "(absent)" } },
      },
    });

    expect(rows.map(r => [r.kind, r.index, r.name, r.operator, r.value, r.complex])).toEqual([
      ["header", 0, "Z", "equalTo", "1", false],
      ["header", 1, "A", "absent", "", false],
      ["query", 0, "q", "doesNotMatch", "x", false],
      ["cookie", 0, "C", "matches", "c.*", false],
      ["body", 0, "", "matchesJsonPath", "$.a", false],
      ["body", 1, "", "contains", "b", false],
    ]);
  });

  for (const [kind, field] of MAPS) {
    it("edits in place and keeps the order: " + kind, () => {
      const stub: any = { request: { [field]: { a: { equalTo: "1" }, b: { equalTo: "2" }, c: { equalTo: "3" } } } };

      expect(renameRequestRow(stub, { kind, index: 1 }, "x")).toBe(1);
      expect(setRequestOperator(stub, { kind, index: 1 }, "contains")).toBeTrue();
      expect(setRequestValue(stub, { kind, index: 1 }, "9")).toBeTrue();
      expect(JSON.stringify(stub.request[field])).toBe(
        '{"a":{"equalTo":"1"},"x":{"contains":"9"},"c":{"equalTo":"3"}}'
      );

      removeRequestRow(stub, { kind, index: 0 });
      expect(JSON.stringify(stub.request[field])).toBe('{"x":{"contains":"9"},"c":{"equalTo":"3"}}');
    });

    it("adds and removes without leftovers: " + kind, () => {
      const stub: any = {};

      expect(addRequestRow(stub, kind, "a")).toBe(0);
      expect(addRequestRow(stub, kind, "b", "matches", ".*")).toBe(1);
      expect(stub).toEqual({ request: { [field]: { a: { equalTo: "" }, b: { matches: ".*" } } } });
      removeRequestRow(stub, { kind, index: 0 });
      removeRequestRow(stub, { kind, index: 0 });
      expect(stub).toEqual({});
    });
  }

  it("edits body patterns in place", () => {
    const stub: any = { request: { bodyPatterns: [{ contains: "a" }, { contains: "b" }] } };

    expect(addRequestRow(stub, "body")).toBe(2);
    setRequestOperator(stub, { kind: "body", index: 0 }, "binaryEqualTo");
    setRequestValue(stub, { kind: "body", index: 1 }, "x");
    expect(stub.request.bodyPatterns).toEqual([{ binaryEqualTo: "a" }, { contains: "x" }, { matchesJsonPath: "" }]);
    removeRequestRow(stub, { kind: "body", index: 0 });
    expect(stub.request.bodyPatterns).toEqual([{ contains: "x" }, { matchesJsonPath: "" }]);
    expect(renameRequestRow(stub, { kind: "body", index: 0 }, "n")).toBe(-1);
  });

  it("keeps parents that were already there", () => {
    const stub: any = { request: { headers: {}, bodyPatterns: [] } };

    addRequestRow(stub, "header", "a");
    addRequestRow(stub, "body");
    addRequestRow(stub, "cookie", "c");
    removeRequestRow(stub, { kind: "header", index: 0 });
    removeRequestRow(stub, { kind: "body", index: 0 });
    removeRequestRow(stub, { kind: "cookie", index: 0 });
    expect(stub).toEqual({ request: { headers: {}, bodyPatterns: [] } });
  });

  it("keeps a created parent that is still used", () => {
    const stub: any = {};
    addRequestRow(stub, "header", "a");
    addRequestRow(stub, "body");
    renameRequestRow(stub, { kind: "header", index: 0 }, "b");
    removeRequestRow(stub, { kind: "header", index: 0 });

    expect(stub).toEqual({ request: { bodyPatterns: [{ matchesJsonPath: "" }] } });
  });

  it("refuses a name that is taken", () => {
    const stub: any = { request: { headers: { a: { equalTo: "1" }, b: { equalTo: "2" } } } };
    const before = JSON.stringify(stub);

    expect(renameRequestRow(stub, { kind: "header", index: 1 }, "a")).toBe(-1);
    expect(addRequestRow(stub, "header", "a")).toBe(-1);
    expect(renameRequestRow(stub, { kind: "header", index: 1 }, "b")).toBe(1);
    expect(JSON.stringify(stub)).toBe(before);
  });

  it("reuses the row that has no name yet", () => {
    const stub: any = { request: { headers: { "": { contains: "1" }, b: { equalTo: "2" } } } };

    expect(addRequestRow(stub, "header")).toBe(0);
    expect(stub.request.headers).toEqual({ "": { contains: "1" }, b: { equalTo: "2" } });
  });

  it("returns the new index when a numeric name moves to the front", () => {
    const stub: any = { request: { queryParameters: { a: { equalTo: "1" }, b: { equalTo: "2" } } } };

    expect(renameRequestRow(stub, { kind: "query", index: 1 }, "7")).toBe(0);
    expect(addRequestRow(stub, "query", "3")).toBe(0);
  });

  it("supports names of object members", () => {
    const stub: any = {};
    addRequestRow(stub, "header", "constructor");
    addRequestRow(stub, "header", "__proto__", "equalTo", "x");

    expect(requestRows(stub).map(r => [r.name, r.value])).toEqual([
      ["constructor", ""],
      ["__proto__", "x"],
    ]);
    expect(setRequestValue(stub, { kind: "header", index: 1 }, "y")).toBeTrue();
    expect(JSON.stringify(stub.request.headers)).toBe('{"constructor":{"equalTo":""},"__proto__":{"equalTo":"y"}}');
  });

  describe("complex matchers stay untouched and can be removed", () => {
    const matchers: any[] = [
      { equalTo: "a", caseInsensitive: true },
      { equalToJson: "{}", ignoreArrayOrder: true },
      { contains: "a", matches: "b" },
      { matchesJsonPath: { expression: "$.a", equalTo: "1" } },
      { and: [{ contains: "a" }] },
      { or: [{ contains: "a" }] },
      { not: { contains: "a" } },
      { hasExactly: [{ equalTo: "a" }] },
      { matchesJsonSchema: { type: "object" } },
      { unknown: "a" },
      { equalTo: 5 },
      {},
      null,
      "text",
    ];

    for (const matcher of matchers) {
      it(JSON.stringify(matcher), () => {
        const stub: any = { request: { headers: { h: matcher }, bodyPatterns: [matcher] } };
        const before = JSON.stringify(stub);

        expect(requestRows(stub).length).toBe(2);
        for (const row of requestRows(stub)) {
          expect(row.complex).toBeTrue();
          expect(JSON.parse(row.json!)).toEqual(matcher);
          expect(setRequestValue(stub, row, "z")).toBeFalse();
          expect(setRequestOperator(stub, row, "equalTo")).toBeFalse();
        }
        expect(JSON.stringify(stub)).toBe(before);

        for (const row of requestRows(stub)) {
          removeRequestRow(stub, row);
        }
        expect(stub).toEqual({ request: { headers: {}, bodyPatterns: [] } });
      });
    }

    it("multipart patterns", () => {
      const pattern = { name: "p", bodyPatterns: [{ contains: "a" }] };
      const stub: any = { request: { multipartPatterns: [pattern, { matchingType: "ANY" }, { contains: "a" }] } };
      const rows = requestRows(stub);

      expect(rows.map(r => [r.kind, r.name, r.complex])).toEqual([
        ["multipart", "p", true],
        ["multipart", "", true],
        ["multipart", "", true],
      ]);
      expect(JSON.parse(rows[0].json!)).toEqual(pattern);
      expect(setRequestValue(stub, rows[2], "b")).toBeFalse();
      removeRequestRow(stub, rows[0]);
      expect(stub.request.multipartPatterns).toEqual([{ matchingType: "ANY" }, { contains: "a" }]);
    });

    it("binaryEqualTo is known for the body only", () => {
      const stub: any = { request: { headers: { h: { binaryEqualTo: "a" } }, bodyPatterns: [{ binaryEqualTo: "a" }] } };

      expect(requestRows(stub).map(r => r.complex)).toEqual([true, false]);
      stub.request.headers.h = { equalTo: "a" };
      expect(setRequestOperator(stub, { kind: "header", index: 0 }, "binaryEqualTo")).toBeFalse();
      expect(stub.request.headers.h).toEqual({ equalTo: "a" });
    });
  });

  describe("equalToJson", () => {
    const body = (matcher: any) => ({ request: { bodyPatterns: [matcher] } }) as any;
    const row = { kind: "body", index: 0 } as const;

    it("shows an object as JSON text and keeps its type", () => {
      const stub = body({ equalToJson: { a: 1 } });

      expect(requestRows(stub)[0]).toEqual(
        jasmine.objectContaining({ complex: false, operator: "equalToJson", value: '{\n  "a": 1\n}' })
      );
      expect(setRequestValue(stub, row, '{"a":[2]}')).toBeTrue();
      expect(stub).toEqual(body({ equalToJson: { a: [2] } }));
    });

    it("refuses invalid JSON for an object", () => {
      const stub = body({ equalToJson: { a: 1 } });

      expect(setRequestValue(stub, row, "{")).toBeFalse();
      expect(setRequestValue(stub, row, '"{}"')).toBeFalse();
      expect(stub).toEqual(body({ equalToJson: { a: 1 } }));
    });

    it("keeps text as text", () => {
      const stub = body({ equalToJson: '{"a":1}' });

      expect(setRequestValue(stub, row, '{"a": 2')).toBeTrue();
      expect(stub).toEqual(body({ equalToJson: '{"a": 2' }));
    });

    it("keeps the value as text for another operator and changes nothing for the same one", () => {
      const stub = body({ equalToJson: { a: 1 } });

      expect(setRequestOperator(stub, row, "equalToJson")).toBeTrue();
      expect(stub).toEqual(body({ equalToJson: { a: 1 } }));
      setRequestOperator(stub, row, "contains");
      expect(stub).toEqual(body({ contains: '{\n  "a": 1\n}' }));
    });
  });

  it("has operators without value", () => {
    const stub: any = { request: { headers: { a: { equalTo: "1" } } } };
    const row = { kind: "header", index: 0 } as const;

    setRequestOperator(stub, row, "absent");
    expect(stub.request.headers.a).toEqual({ absent: true });
    expect(setRequestValue(stub, row, "x")).toBeFalse();
    expect(stub.request.headers.a).toEqual({ absent: true });
    setRequestOperator(stub, row, "equalTo");
    expect(stub.request.headers.a).toEqual({ equalTo: "" });
    setRequestOperator(stub, row, "anything");
    expect(stub.request.headers.a).toEqual({ anything: "anything" });
  });

  it("ignores rows that do not exist and parents of another type", () => {
    const stub: any = { request: { headers: "x", bodyPatterns: {} } };
    const before = JSON.stringify(stub);

    expect(requestRows(stub)).toEqual([]);
    expect(addRequestRow(stub, "header")).toBe(-1);
    expect(addRequestRow(stub, "body")).toBe(-1);
    expect(renameRequestRow(stub, { kind: "cookie", index: 3 }, "a")).toBe(-1);
    expect(setRequestValue(stub, { kind: "body", index: 3 }, "a")).toBeFalse();
    removeRequestRow(stub, { kind: "header", index: 0 });
    removeRequestRow(stub, { kind: "body", index: 0 });
    expect(JSON.stringify(stub)).toBe(before);
  });

  describe("url", () => {
    for (const from of URL_TYPES) {
      it("switches the type and keeps value and position: " + from, () => {
        for (const to of URL_TYPES) {
          const stub: any = { request: { method: "GET", [from]: "/a", headers: {} } };
          expect(getUrl(stub)).toEqual({ type: from, value: "/a" });
          expect(setUrlType(stub, to)).toBeTrue();
          expect(JSON.stringify(stub)).toBe(`{"request":{"method":"GET","${to}":"/a","headers":{}}}`);
        }
      });
    }

    it("edits, removes and adds", () => {
      const stub: any = { request: { url: "/a" } };

      setUrlValue(stub, "/b");
      expect(stub).toEqual({ request: { url: "/b" } });
      setUrlValue(stub, "");
      expect(stub).toEqual({ request: { url: "" } });
      setUrlType(stub, undefined);
      expect(stub).toEqual({ request: {} });
      expect(getUrl(stub)).toEqual({ type: undefined, value: "" });
      setUrlValue(stub, "");
      expect(stub).toEqual({ request: {} });
      setUrlValue(stub, "/c");
      expect(stub).toEqual({ request: { urlPath: "/c" } });
    });

    it("leaves no created parent behind", () => {
      const stub: any = {};
      setUrlType(stub, "urlPattern");
      expect(stub).toEqual({ request: { urlPattern: "" } });
      setUrlType(stub, undefined);
      expect(stub).toEqual({});
    });

    it("never overwrites a second url field", () => {
      const stub: any = { request: { urlPath: "/a", url: "/b" } };

      expect(getUrl(stub)).toEqual({ type: "url", value: "/b" });
      expect(setUrlType(stub, "urlPath")).toBeFalse();
      expect(stub).toEqual({ request: { urlPath: "/a", url: "/b" } });
    });

    it("treats a null field as unset", () => {
      const stub: any = { request: { url: null, urlPath: "/a" } };

      expect(getUrl(stub)).toEqual({ type: "urlPath", value: "/a" });
      expect(setUrlType(stub, "url")).toBeTrue();
      expect(stub).toEqual({ request: { url: "/a" } });
    });
  });
});
