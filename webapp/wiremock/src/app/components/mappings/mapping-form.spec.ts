import { StubJson } from "../../model/stub-form/json-tree";
import { MappingForm } from "./mapping-form";

describe("MappingForm", () => {
  let stub: StubJson;
  let form: MappingForm;

  const load = (value: StubJson) => {
    stub = value;
    form = new MappingForm(stub);
  };
  const names = () => form.requestRows().map(row => row.name);

  describe("rows with names", () => {
    beforeEach(() => load({ request: { headers: { A: { equalTo: "1" }, B: { equalTo: "2" } } }, response: {} }));

    it("adds a row that must get a name", () => {
      const key = form.addRequest("header")!;

      expect(form.requestRows().map(row => row.key)).toContain(key);
      expect(form.error).toBe("Header without a name");

      form.rename("header", key, "C");
      expect(form.error).toBeUndefined();
      expect(stub["request"].headers.C).toEqual({ equalTo: "" });
    });

    it("keeps the row without a name instead of adding a second one", () => {
      expect(form.addRequest("header")).toBe(form.addRequest("header"));
      expect(names()).toEqual(["A", "B", ""]);
    });

    it("keeps a taken name as text and blocks", () => {
      const key = form.requestRows()[1].key;

      form.rename("header", key, "A");

      expect(names()).toEqual(["A", "A"]);
      expect(form.requestRows()[1].nameError).toBeTruthy();
      expect(form.error).toBe("Header exists twice: A");
      expect(form.hasPendingText).toBeTrue();
      expect(Object.keys(stub["request"].headers)).toEqual(["A", "B"]);

      form.rename("header", key, "AB");
      expect(form.error).toBeUndefined();
      expect(Object.keys(stub["request"].headers)).toEqual(["A", "AB"]);
    });

    it("takes a name over as soon as it is free", () => {
      const [first, second] = form.requestRows().map(row => row.key);
      form.rename("header", second, "A");

      form.remove("header", first);

      expect(form.error).toBeUndefined();
      expect(stub["request"].headers).toEqual({ A: { equalTo: "2" } });
    });

    it("keeps order and keys when a numeric name moves in the JSON", () => {
      const keys = form.requestRows().map(row => row.key);

      form.rename("header", keys[1], "1");
      form.setRequestValue("header", keys[0], "changed");

      expect(names()).toEqual(["A", "1"]);
      expect(form.requestRows().map(row => row.key)).toEqual(keys);
      expect(stub["request"].headers).toEqual({ "1": { equalTo: "2" }, A: { equalTo: "changed" } });
    });

    it("keeps the other keys when a row is removed", () => {
      const keys = form.requestRows().map(row => row.key);

      form.remove("header", keys[0]);
      form.setRequestValue("header", keys[1], "new");

      expect(form.requestRows().map(row => row.key)).toEqual([keys[1]]);
      expect(stub["request"].headers).toEqual({ B: { equalTo: "new" } });
    });

    it("gives the same keys after loading an equal stub", () => {
      form.rename("header", form.addRequest("header")!, "C");
      const keys = form.requestRows().map(row => row.key);

      form.load(JSON.parse(JSON.stringify(stub)));

      expect(form.requestRows().map(row => row.key)).toEqual(keys);
    });
  });

  it("does the same for response and proxy headers", () => {
    load({ response: { headers: { A: ["x", "y"] }, additionalProxyRequestHeaders: { P: "1" } } });

    const key = form.addHeader("headers")!;
    form.rename("headers", key, "B");
    form.setHeaderValue("headers", key, 0, "b");
    form.setHeaderValue("headers", form.headerRows("headers")[0].key, 1, "z");
    form.rename("additionalProxyRequestHeaders", form.headerRows("additionalProxyRequestHeaders")[0].key, "");

    expect(stub["response"].headers).toEqual({ A: ["x", "z"], B: "b" });
    expect(form.error).toBe("Proxy header without a name");
  });

  it("shows multipart patterns not as rows", () => {
    load({ request: { multipartPatterns: [{}], bodyPatterns: [{ contains: "a" }] } });

    expect(form.requestRows().map(row => row.group)).toEqual(["body"]);
  });

  it("keeps the typed JSON as it is and blocks while it is invalid", () => {
    load({ request: { bodyPatterns: [{ equalToJson: { a: 1 } }] } });
    const key = form.requestRows()[0].key;

    form.setRequestValue("body", key, '{"a":');
    expect(form.requestRows()[0].value).toBe('{"a":');
    expect(form.error).toBe("Body: invalid JSON");

    form.setRequestValue("body", key, '{"a":2}');
    expect(form.requestRows()[0].value).toBe('{"a":2}');
    expect(form.error).toBeUndefined();
    expect(stub["request"].bodyPatterns).toEqual([{ equalToJson: { a: 2 } }]);
  });

  it("takes the invalid text over into an operator with text", () => {
    load({ request: { bodyPatterns: [{ equalToJson: { a: 1 } }] } });
    const key = form.requestRows()[0].key;
    form.setRequestValue("body", key, "abc");

    form.setOperator("body", key, "contains");

    expect(form.error).toBeUndefined();
    expect(stub["request"].bodyPatterns).toEqual([{ contains: "abc" }]);
  });

  describe("options", () => {
    beforeEach(() => load({ response: { status: 200, fixedDelayMilliseconds: 10 } }));

    it("keeps text that is no number and blocks", () => {
      form.setNumber("fixedDelayMilliseconds", "1x");

      expect(form.text("fixedDelayMilliseconds")).toBe("1x");
      expect(form.error).toBe("Delay: not a number");
      expect(stub["response"].fixedDelayMilliseconds).toBe(10);

      form.setNumber("fixedDelayMilliseconds", "20");
      expect(form.error).toBeUndefined();
      expect(stub["response"].fixedDelayMilliseconds).toBe(20);
    });

    it("needs a number for an option, only the status may be blank", () => {
      form.setNumber("status", "");
      expect(form.error).toBeUndefined();
      expect("status" in stub["response"]).toBeFalse();

      form.setNumber("fixedDelayMilliseconds", " ");
      expect(form.error).toBe("Delay: not a number");
    });

    it("forgets the error with the removed option", () => {
      form.setNumber("fixedDelayMilliseconds", "x");

      form.removeOption("fixedDelayMilliseconds");

      expect(form.has("fixedDelayMilliseconds")).toBeFalse();
      expect(form.error).toBeUndefined();
    });

    it("needs a scenario name and a file name", () => {
      form.setText("scenarioName", "");
      expect(form.error).toBe("Scenario without a name");
      form.removeOption("scenarioName");

      form.setText("bodyFileName", "");
      expect(form.error).toBe("Body file without a name");
    });
  });

  describe("body", () => {
    it("keeps invalid JSON as text until it is valid or the type is text", () => {
      load({ response: { jsonBody: { a: 1 } } });

      form.setBodyText('{"a"');
      expect(form.body()).toEqual({ type: "jsonBody", text: '{"a"' });
      expect(form.error).toBe("Body: invalid JSON");

      form.setBodyType("body");
      expect(form.body()).toEqual({ type: "body", text: '{"a"' });
      expect(form.error).toBeUndefined();
      expect(stub["response"]).toEqual({ body: '{"a"' });
    });

    it("waits with the type JSON for valid text", () => {
      load({ response: { body: "{" } });

      form.setBodyType("jsonBody");
      expect(form.body()).toEqual({ type: "jsonBody", text: "{" });
      expect(form.error).toBe("Body: invalid JSON");
      expect(stub["response"]).toEqual({ body: "{" });

      form.setBodyText("{}");
      expect(form.error).toBeUndefined();
      expect(stub["response"]).toEqual({ jsonBody: {} });
      expect(form.body()!.text).toBe("{}");
    });
  });

  it("keeps the url and its type", () => {
    load({ request: { url: "/a", urlPath: "/b" } });

    form.setUrlType("urlPath");
    expect(form.urlType()).toBe("urlPath");
    expect(form.error).toBe("URL: urlPath is already set");

    form.setUrlType("urlPattern");
    form.setUrl("/c");
    expect(form.error).toBeUndefined();
    expect(stub["request"]).toEqual({ urlPattern: "/c", urlPath: "/b" });
  });

  it("edits the webhooks between other listeners", () => {
    load({ serveEventListeners: [{ name: "webhook", parameters: { url: "a" } }, { name: "x" }] });

    const key = form.addWebhook()!;
    form.remove("webhook", form.webhookRows()[0].key);
    form.setWebhookUrl(key, "b");

    expect(stub["serveEventListeners"].length).toBe(2);
    expect(stub["serveEventListeners"][1].parameters.url).toBe("b");
    expect(form.webhookRows().map(row => row.value)).toEqual(["b"]);
  });
});
