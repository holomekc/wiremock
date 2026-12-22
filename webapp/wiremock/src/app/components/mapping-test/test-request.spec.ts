import { contentTypeOf, rawRequestOf, requestFor, TestRequest } from "./test-request";

describe("test request", () => {
  const request = (overrides: Partial<TestRequest>): TestRequest => ({
    method: "GET",
    url: "/a",
    query: [],
    headers: [],
    body: "",
    ...overrides,
  });

  it("has a field for every value the mapping asks for", () => {
    const suggested = requestFor({
      request: {
        method: "POST",
        urlPath: "/a",
        queryParameters: { q: { equalTo: "x y" }, other: { matches: "[b-d]" }, no: { absent: true } },
        headers: { "X-Id": { equalTo: "7" }, "X-Date": { before: "now" }, "X-Not": { doesNotMatch: "a" } },
        bodyPatterns: [{ matchesJsonPath: "$.a" }, { equalToJson: { a: 1 } }],
      },
    });

    expect(suggested).toEqual({
      method: "POST",
      url: "/a",
      query: [
        { name: "q", value: "x y" },
        { name: "other", value: "b" },
      ],
      headers: [
        { name: "X-Id", value: "7" },
        { name: "X-Date", value: "", hint: 'before "now"' },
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
    expect(type({ contains: "xml" })).toEqual([{ name: "content-type", value: "application/xml" }]);
    expect(type({ contains: "form" })[0].value).toBe("application/x-www-form-urlencoded");
    expect(type({ matches: "text/html" })).toEqual([{ name: "content-type", value: "text/html" }]);
    expect(type({ matches: ".*json.*" })).toEqual([{ name: "content-type", value: "application/json" }]);
  });

  it("has a URL that fits a pattern or a template", () => {
    const url = (request: object) => requestFor({ request }).url;

    expect(url({ urlPathPattern: "/orders/\\d{3}" })).toBe("/orders/111");
    expect(url({ urlPattern: "/(?!a)a" })).toBe("/(?!a)a");
    expect(url({ urlPathTemplate: "/a/{x}/{y}", pathParameters: { y: { equalTo: "b c" } } })).toBe("/a/1/b%20c");
  });

  it("has a row for each value of a repeated parameter", () => {
    const query = { id: { hasExactly: [{ equalTo: "1" }, { equalTo: "2" }] } };

    expect(requestFor({ request: { queryParameters: query } }).query).toEqual([
      { name: "id", value: "1" },
      { name: "id", value: "2" },
    ]);
  });

  it("has a body for JSON paths and form parameters", () => {
    const json = requestFor({ request: { bodyPatterns: [{ matchesJsonPath: "$.a" }, { matchesJsonPath: "$.b" }] } });
    expect(JSON.parse(json.body)).toEqual({ a: "1", b: "1" });
    expect(json.method).toBe("POST");

    const form = requestFor({ request: { method: "POST", formParameters: { a: { equalTo: "x y" } } } });
    expect(form.body).toBe("a=x%20y");
    expect(form.headers).toEqual([{ name: "Content-Type", value: "application/x-www-form-urlencoded" }]);
  });

  it("logs in with the credentials of the mapping", () => {
    expect(requestFor({ request: { basicAuthCredentials: { username: "ä", password: "b" } } }).headers).toEqual([
      { name: "Authorization", value: "Basic w6Q6Yg==" },
    ]);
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
      { name: "C", value: "", hint: "before now" },
    ];
    const query = [{ name: "d e", value: "ü" }];

    expect(rawRequestOf(request({ url: " /a?b=c ", query, headers, body: " \n" }))).toEqual({
      method: "GET",
      url: "/a?b=c&d%20e=%C3%BC",
      headers: { A: "1:2", B: "" },
      body: undefined,
    });
    expect(rawRequestOf(request({ body: "a\n\nb" }))).toEqual(jasmine.objectContaining({ body: "a\n\nb" }));
  });

  it("says what is wrong", () => {
    expect(rawRequestOf(request({ url: " " }))).toEqual({ error: "No URL" });
    expect(rawRequestOf(request({ query: [{ name: "", value: "x" }] }))).toEqual({ error: "Invalid query: x" });
    expect(rawRequestOf(request({ headers: [{ name: "B d", value: "x" }] }))).toEqual({ error: "Invalid header: B d" });
    expect(rawRequestOf(request({ headers: [{ name: "", value: "x" }] }))).toEqual({ error: "Invalid header: x" });
  });
});
