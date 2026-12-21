import {
  addHeader,
  addWebhook,
  BODY_TYPES,
  getBody,
  headerRows,
  isTemplating,
  removeBody,
  removeHeader,
  removeWebhook,
  renameHeader,
  setBodyText,
  setBodyType,
  setHeaderValues,
  setTemplating,
  setWebhookUrl,
  webhooks,
} from "./response-form";

describe("response form", () => {
  for (const group of ["headers", "additionalProxyRequestHeaders"] as const) {
    describe(group, () => {
      const stubOf = (headers: any): any => ({ response: { [group]: headers } });

      it("lists single, multiple and complex values", () => {
        const rows = headerRows(stubOf({ B: "1", A: ["x", "y"], C: { a: 1 }, D: 5 }), group);

        expect(rows.map(r => [r.index, r.name, r.values, r.complex])).toEqual([
          [0, "B", ["1"], false],
          [1, "A", ["x", "y"], false],
          [2, "C", [], true],
          [3, "D", ["5"], false],
        ]);
        expect(JSON.parse(rows[2].json!)).toEqual({ a: 1 });
      });

      it("edits in place and keeps the order", () => {
        const stub = stubOf({ a: "1", b: ["2", "3"], c: "4" });

        expect(renameHeader(stub, group, 1, "x")).toBe(1);
        expect(setHeaderValues(stub, group, 0, ["9"])).toBeTrue();
        expect(setHeaderValues(stub, group, 1, ["2"])).toBeTrue();
        expect(setHeaderValues(stub, group, 2, ["4", "5"])).toBeTrue();
        expect(JSON.stringify(stub)).toBe(JSON.stringify(stubOf({ a: "9", x: ["2"], c: ["4", "5"] })));
        removeHeader(stub, group, 0);
        expect(stub).toEqual(stubOf({ x: ["2"], c: ["4", "5"] }));
      });

      it("keeps the type of values that did not change", () => {
        const stub = stubOf({ a: 5, b: [1, "2"] });
        setHeaderValues(stub, group, 0, ["5"]);
        setHeaderValues(stub, group, 1, ["1", "3"]);

        expect(stub).toEqual(stubOf({ a: 5, b: [1, "3"] }));
      });

      it("adds and removes without leftovers", () => {
        const stub: any = {};

        expect(addHeader(stub, group)).toBe(0);
        expect(addHeader(stub, group)).toBe(0);
        renameHeader(stub, group, 0, "a");
        expect(addHeader(stub, group, "b", "1")).toBe(1);
        expect(stub).toEqual(stubOf({ a: "", b: "1" }));
        removeHeader(stub, group, 0);
        removeHeader(stub, group, 0);
        expect(stub).toEqual({});
      });

      it("refuses taken names, no values and complex rows", () => {
        const stub = stubOf({ a: "1", b: "2", c: { x: 1 } });
        const before = JSON.stringify(stub);

        expect(renameHeader(stub, group, 1, "a")).toBe(-1);
        expect(addHeader(stub, group, "a")).toBe(-1);
        expect(setHeaderValues(stub, group, 0, [])).toBeFalse();
        expect(setHeaderValues(stub, group, 2, ["x"])).toBeFalse();
        expect(setHeaderValues(stub, group, 7, ["x"])).toBeFalse();
        expect(JSON.stringify(stub)).toBe(before);
        removeHeader(stub, group, 2);
        expect(stub).toEqual(stubOf({ a: "1", b: "2" }));
      });
    });
  }

  describe("body", () => {
    it("shows each type", () => {
      expect(getBody({})).toBeUndefined();
      expect(getBody({ response: { body: "" } })).toEqual({ type: "body", text: "" });
      expect(getBody({ response: { base64Body: "YQ==" } })).toEqual({ type: "base64Body", text: "YQ==" });
      expect(getBody({ response: { jsonBody: { a: 1 } } })).toEqual({ type: "jsonBody", text: '{\n  "a": 1\n}' });
      expect(getBody({ response: { jsonBody: null } })).toEqual({ type: "jsonBody", text: "null" });
    });

    it("edits in place", () => {
      const stub: any = { response: { jsonBody: { a: 1 }, status: 200 } };

      expect(setBodyText(stub, '{"a":2}')).toBeTrue();
      expect(JSON.stringify(stub)).toBe('{"response":{"jsonBody":{"a":2},"status":200}}');
      expect(setBodyText(stub, "{")).toBeFalse();
      expect(stub.response.jsonBody).toEqual({ a: 2 });
      setBodyText(stub, '"text"');
      expect(stub.response.jsonBody).toBe("text");

      const text: any = { response: { body: '{"a":1}' } };
      setBodyText(text, "{");
      expect(text).toEqual({ response: { body: "{" } });
      expect(setBodyText({}, "a")).toBeFalse();
    });

    it("adds and removes without leftovers", () => {
      const expected = { body: "", jsonBody: {}, base64Body: "" };
      for (const type of BODY_TYPES) {
        const stub: any = {};
        expect(setBodyType(stub, type)).toBeTrue();
        expect(stub).toEqual({ response: { [type]: expected[type] } });
        removeBody(stub);
        expect(stub).toEqual({});
      }
    });

    it("keeps the content when the type changes", () => {
      const stub: any = { response: { body: '{"a":"ä"}', status: 200 } };

      expect(setBodyType(stub, "jsonBody")).toBeTrue();
      expect(JSON.stringify(stub)).toBe('{"response":{"jsonBody":{"a":"ä"},"status":200}}');
      expect(setBodyType(stub, "base64Body")).toBeTrue();
      expect(setBodyType(stub, "body")).toBeTrue();
      expect(JSON.parse(stub.response.body)).toEqual({ a: "ä" });
      expect(Object.keys(stub.response)).toEqual(["body", "status"]);
    });

    it("turns a blank body into an empty JSON object", () => {
      const stub: any = { response: { body: "" } };

      expect(setBodyType(stub, "jsonBody")).toBeTrue();
      expect(stub).toEqual({ response: { jsonBody: {} } });
    });

    const misfits: [any, "body" | "jsonBody"][] = [
      [{ body: "text" }, "jsonBody"],
      [{ base64Body: "/w==" }, "body"],
      [{ base64Body: "%" }, "body"],
      [{ jsonBody: { a: 1 }, body: "1" }, "jsonBody"],
    ];
    for (const [response, type] of misfits) {
      it(`refuses ${type} for ${JSON.stringify(response)}`, () => {
        const stub = { response: { ...response } };

        expect(setBodyType(stub, type)).toBeFalse();
        expect(stub).toEqual({ response });
      });
    }
  });

  describe("templating", () => {
    it("is switched on and off without leftovers", () => {
      const stub: any = {};

      expect(isTemplating(stub)).toBeFalse();
      expect(setTemplating(stub, true)).toBeTrue();
      expect(stub).toEqual({ response: { transformers: ["response-template"] } });
      expect(isTemplating(stub)).toBeTrue();
      setTemplating(stub, true);
      expect(stub.response.transformers.length).toBe(1);
      setTemplating(stub, false);
      expect(stub).toEqual({});
    });

    it("keeps other transformers", () => {
      const stub: any = { response: { transformers: ["a"] } };
      setTemplating(stub, true);
      expect(stub.response.transformers).toEqual(["a", "response-template"]);
      setTemplating(stub, false);
      expect(stub).toEqual({ response: { transformers: ["a"] } });
    });

    it("refuses transformers of another type", () => {
      const stub: any = { response: { transformers: "a" } };

      expect(setTemplating(stub, true)).toBeFalse();
      expect(stub).toEqual({ response: { transformers: "a" } });
    });
  });

  describe("webhooks", () => {
    it("lists the webhooks among all listeners", () => {
      const hook = (url: any) => ({ name: "webhook", parameters: { method: "PUT", url } });

      expect(webhooks({})).toEqual([]);
      expect(
        webhooks({
          serveEventListeners: [hook("a"), { name: "x", parameters: { url: "no" } }, { name: "webhook" }, null],
        })
      ).toEqual([
        { index: 0, url: "a" },
        { index: 2, url: "" },
      ]);
    });

    it("changes only the url", () => {
      const stub: any = {
        serveEventListeners: [
          { name: "x" },
          { name: "webhook", parameters: { url: "a", body: "b" } },
          { name: "webhook" },
        ],
      };

      expect(setWebhookUrl(stub, 1, "c")).toBeTrue();
      expect(setWebhookUrl(stub, 2, "d")).toBeTrue();
      expect(setWebhookUrl(stub, 0, "e")).toBeFalse();
      expect(JSON.stringify(stub.serveEventListeners)).toBe(
        '[{"name":"x"},{"name":"webhook","parameters":{"url":"c","body":"b"}},{"name":"webhook","parameters":{"url":"d"}}]'
      );
    });

    it("adds and removes without leftovers", () => {
      const stub: any = {};

      expect(addWebhook(stub, "http://a")).toBe(0);
      expect(stub.serveEventListeners[0].name).toBe("webhook");
      expect(webhooks(stub)).toEqual([{ index: 0, url: "http://a" }]);
      removeWebhook(stub, 0);
      expect(stub).toEqual({});
    });

    it("leaves other listeners and other types alone", () => {
      const stub: any = { serveEventListeners: [{ name: "x" }] };
      removeWebhook(stub, 0);
      expect(addWebhook(stub)).toBe(1);
      removeWebhook(stub, 1);
      expect(stub).toEqual({ serveEventListeners: [{ name: "x" }] });

      const odd: any = { serveEventListeners: {} };
      expect(addWebhook(odd)).toBe(-1);
      expect(odd).toEqual({ serveEventListeners: {} });
    });
  });
});
