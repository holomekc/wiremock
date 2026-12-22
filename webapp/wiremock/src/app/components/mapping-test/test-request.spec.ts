import { contentTypeOf, rawRequestOf, requestFor, TestRequest } from "./test-request";

describe("test request", () => {
  const request = (overrides: Partial<TestRequest>): TestRequest => ({
    method: "GET",
    url: "/a",
    headers: [],
    body: "",
    ...overrides,
  });

  it("has the plain values the mapping asks for", () => {
    const suggested = requestFor({
      request: {
        method: "POST",
        urlPath: "/a",
        queryParameters: { q: { equalTo: "x y" }, other: { matches: "." } },
        headers: { "X-Id": { equalTo: "7" }, "X-Other": { contains: "a" } },
        bodyPatterns: [{ matchesJsonPath: "$.a" }, { equalToJson: { a: 1 } }],
      },
    });

    expect(suggested).toEqual({
      method: "POST",
      url: "/a?q=x%20y",
      headers: [
        { name: "X-Id", value: "7" },
        { name: "Content-Type", value: "application/json" },
      ],
      body: '{\n  "a": 1\n}',
    });
  });

  it("uses GET for ANY, without a body and its type", () => {
    expect(requestFor({ request: { method: "ANY", url: "/a" } })).toEqual(request({}));
    expect(requestFor({})).toEqual(request({ url: "/" }));
  });

  it("finds the content type in a matcher", () => {
    const type = (matcher: object) =>
      requestFor({
        request: { url: "/", headers: { "content-type": matcher }, bodyPatterns: [{ equalTo: "x" }] },
      }).headers;

    expect(type({ equalTo: "text/plain" })).toEqual([{ name: "content-type", value: "text/plain" }]);
    expect(type({ contains: "xml" })).toEqual([{ name: "Content-Type", value: "application/xml" }]);
    expect(type({ matches: "text/html" })).toEqual([{ name: "Content-Type", value: "text/html" }]);
  });

  it("knows the content type, however the header is written", () => {
    expect(contentTypeOf(request({ headers: [{ name: " content-TYPE", value: "text/xml" }] }))).toBe("text/xml");
    expect(contentTypeOf(request({}))).toBe("");
  });

  it("is sent without empty rows and an empty body", () => {
    const headers = [
      { name: " A ", value: " 1:2 " },
      { name: "", value: " " },
      { name: "B", value: "" },
    ];

    expect(rawRequestOf(request({ url: " /a?b=c ", headers, body: " \n" }))).toEqual({
      method: "GET",
      url: "/a?b=c",
      headers: { A: "1:2", B: "" },
      body: undefined,
    });
    expect(rawRequestOf(request({ body: "a\n\nb" }))).toEqual(jasmine.objectContaining({ body: "a\n\nb" }));
  });

  it("says what is wrong", () => {
    expect(rawRequestOf(request({ url: " " }))).toEqual({ error: "No URL" });
    expect(rawRequestOf(request({ headers: [{ name: "B d", value: "x" }] }))).toEqual({ error: "Invalid header: B d" });
    expect(rawRequestOf(request({ headers: [{ name: "", value: "x" }] }))).toEqual({ error: "Invalid header: x" });
  });
});
