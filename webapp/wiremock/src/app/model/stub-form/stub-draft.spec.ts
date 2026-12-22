import { StubMapping } from "../wiremock/stub-mapping";
import { StubDraft } from "./stub-draft";
import { addRequestRow, removeRequestRow, requestRows, setRequestOperator } from "./request-form";
import { setOption } from "./stub-options";

const EVERYTHING = {
  zUnknown: { b: 1, a: [null, { x: "" }] },
  id: "1",
  name: "",
  persistent: false,
  request: {
    method: "GET",
    url: "/a",
    headers: { B: { equalTo: "x", caseInsensitive: true }, A: { absent: true }, C: {}, D: { not: { equalTo: "" } } },
    queryParameters: {},
    cookies: null,
    bodyPatterns: [{ equalToJson: { a: 1 } }, { and: [{ contains: "a" }] }, "odd"],
    multipartPatterns: [{ matchingType: "ANY", bodyPatterns: [] }],
    basicAuth: { username: "u", password: "p" },
  },
  response: { status: 200, jsonBody: null, headers: { "Set-Cookie": ["a", "b"], N: 5 }, delayDistribution: {} },
  serveEventListeners: [{ name: "webhook" }, { name: "other", parameters: null }],
  metadata: { "wiremock-gui": {}, other: 1 },
};

describe("StubDraft", () => {
  const stubs: [string, any][] = [
    ["everything", EVERYTHING],
    ["empty", {}],
    ["odd shapes", { request: null, response: [], metadata: "x", serveEventListeners: {} }],
    ["odd children", { request: { headers: [], bodyPatterns: {}, url: null }, response: { headers: "x" } }],
    ["__proto__ key", JSON.parse('{"request":{"headers":{"__proto__":{"equalTo":"a"},"b":{"equalTo":"c"}}}}')],
  ];

  for (const [name, stub] of stubs) {
    it("serialises an untouched stub unchanged: " + name, () => {
      const draft = new StubDraft(JSON.stringify(stub));

      expect(JSON.stringify(JSON.parse(draft.text))).toBe(JSON.stringify(stub));
      expect(draft.dirty).toBeFalse();
    });
  }

  it("takes a stub mapping without changing or sharing it", () => {
    const source = new StubMapping().deserialize(<any>{ uuid: "a", request: { url: "/a" }, response: { status: 200 } });
    const draft = new StubDraft(source);

    setOption(draft.stub, "status", 404);

    expect(source.response.status).toBe(200);
    expect(Object.getOwnPropertyNames(source)).not.toContain("_code");
    expect(JSON.parse(draft.text)).toEqual({ uuid: "a", request: { url: "/a" }, response: { status: 404 } });
  });

  it("keeps numbers as they are written", () => {
    const text = '{\n  "id": 12345678901234567890,\n  "n": [\n    1.0\n  ]\n}';
    const draft = new StubDraft({});

    expect(draft.setText(text)).toBeUndefined();

    expect(draft.text).toBe(text);
    draft.markSaved();
    expect(draft.dirty).toBeFalse();
    draft.discard();
    expect(draft.text).toBe(text);

    draft.setText(text.replace("1.0", "1"));
    expect(draft.dirty).withContext("1 is another text than 1.0").toBeTrue();
    draft.setText(text);
    expect(draft.dirty).toBeFalse();
  });

  it("is dirty only while the content differs from the saved stub", () => {
    const draft = new StubDraft({ priority: 1, name: "a" });

    setOption(draft.stub, "priority", 2);
    expect(draft.dirty).toBeTrue();
    setOption(draft.stub, "priority", 1);
    expect(draft.dirty).toBeFalse();
    expect(draft.setText('{"name":"a","priority":1}')).toBeUndefined();
    expect(draft.dirty).toBeFalse();
    draft.setText('{"name":"a","priority":1,"extra":null}');
    expect(draft.dirty).toBeTrue();
  });

  it("notices changed array order, length, keys and types", () => {
    const dirty = (saved: any, text: string) => {
      const draft = new StubDraft(saved);
      draft.setText(text);
      return draft.dirty;
    };

    expect(dirty({ a: [1, 2] }, '{"a":[2,1]}')).toBeTrue();
    expect(dirty({ a: [1] }, '{"a":[1,2]}')).toBeTrue();
    expect(dirty({ a: [1, 2] }, '{"a":[1]}')).toBeTrue();
    expect(dirty({ a: 1, b: 2 }, '{"a":1}')).toBeTrue();
    expect(dirty({ a: [] }, '{"a":{}}')).toBeTrue();
    expect(dirty({ a: null }, '{"a":{}}')).toBeTrue();
    expect(dirty({ a: 1 }, '{"a":"1"}')).toBeTrue();
    expect(dirty({ a: 1 }, '{"b":1}')).toBeTrue();
  });

  it("discards to the saved stub, also repeatedly", () => {
    const draft = new StubDraft(EVERYTHING);
    addRequestRow(draft.stub, "header");
    draft.discard();
    expect(draft.stub).toEqual(EVERYTHING);
    expect(draft.dirty).toBeFalse();

    setOption(draft.stub, "status", 1);
    draft.discard();
    expect(draft.stub).toEqual(EVERYTHING);
  });

  it("is clean after saving and discards to the new state", () => {
    const draft = new StubDraft({ name: "a" });
    setOption(draft.stub, "name", "b");
    draft.markSaved();
    expect(draft.dirty).toBeFalse();

    setOption(draft.stub, "name", "c");
    draft.discard();
    expect(draft.stub).toEqual({ name: "b" });
  });

  it("starts dirty when it is not the saved stub", () => {
    const draft = new StubDraft({ name: "copy" }, {});

    expect(draft.dirty).toBeTrue();
    draft.discard();
    expect(draft.stub).toEqual({});
  });

  it("reports invalid JSON and keeps the draft", () => {
    const draft = new StubDraft({ name: "a" });
    const stub = draft.stub;

    for (const text of ["{", "", "5", "null", "[]", '"a"']) {
      expect(draft.setText(text)).withContext(text).toEqual(jasmine.any(String));
      expect(draft.stub).toBe(stub);
      expect(draft.stub).toEqual({ name: "a" });
    }
  });

  it("keeps the draft object when the text only differs in formatting", () => {
    const draft = new StubDraft({});
    const index = addRequestRow(draft.stub, "header", "A");
    expect(draft.setText(JSON.stringify(draft.stub))).toBeUndefined();
    removeRequestRow(draft.stub, { kind: "header", index });

    expect(draft.stub).toEqual({});
  });

  it("shows edits of the JSON text in the form and back", () => {
    const draft = new StubDraft({});
    draft.setText('{"request":{"cookies":{"a":{"equalTo":"b"}}}}');

    expect(requestRows(draft.stub).map(row => row.name)).toEqual(["a"]);
    setRequestOperator(draft.stub, { kind: "cookie", index: 0 }, "contains");
    expect(JSON.parse(draft.text)).toEqual({ request: { cookies: { a: { contains: "b" } } } });
  });
});
