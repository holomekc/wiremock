import { parseRequest, requestFor } from "./raw-request";

describe("raw request", () => {
  it("has the plain values the mapping asks for", () => {
    const text = requestFor({
      request: {
        method: "POST",
        urlPath: "/a",
        queryParameters: { q: { equalTo: "x y" }, other: { matches: "." } },
        headers: { "X-Id": { equalTo: "7" }, "X-Other": { contains: "a" } },
        bodyPatterns: [{ matchesJsonPath: "$.a" }, { equalToJson: { a: 1 } }],
      },
    });

    expect(text).toBe('POST /a?q=x%20y\nX-Id: 7\ncontent-type: application/json\n\n{\n  "a": 1\n}');
  });

  it("uses GET for ANY and has no body", () => {
    expect(requestFor({ request: { method: "ANY", url: "/a" } })).toBe("GET /a\ncontent-type: application/json");
    expect(requestFor({})).toBe("GET /\ncontent-type: application/json");
  });

  it("finds the content type in a matcher", () => {
    const type = (matcher: object) =>
      requestFor({ request: { url: "/", headers: { "Content-Type": matcher } } }).split("\n")[1];

    expect(type({ equalTo: "text/plain" })).toBe("Content-Type: text/plain");
    expect(type({ contains: "xml" })).toBe("content-type: application/xml");
    expect(type({ matches: "text/html" })).toBe("content-type: text/html");
  });

  it("is parsed back", () => {
    expect(parseRequest("post /a?b=c\nA: 1:2\nB:x\n\nline 1\n\nline 2")).toEqual({
      method: "POST",
      url: "/a?b=c",
      headers: { A: "1:2", B: "x" },
      body: "line 1\n\nline 2",
    });
    expect(parseRequest("GET /a")).toEqual({ method: "GET", url: "/a", headers: {}, body: undefined });
  });

  it("says what is wrong", () => {
    expect(parseRequest("")).toEqual({ error: "No URL" });
    expect(parseRequest("GET")).toEqual({ error: "No URL" });
    expect(parseRequest("G(T /a")).toEqual({ error: "Invalid method: G(T" });
    expect(parseRequest("GET /a\nnothing")).toEqual({ error: "Invalid header: nothing" });
    expect(parseRequest("GET /a\nB d: x")).toEqual({ error: "Invalid header: B d: x" });
  });
});
