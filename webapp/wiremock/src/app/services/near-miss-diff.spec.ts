import { DiffSection, NearMissDiff } from "./near-miss-diff";
import { LoggedRequest } from "../model/wiremock/logged-request";

const request = (overrides: Partial<LoggedRequest>): LoggedRequest => {
  return new LoggedRequest().deserialize({ method: "GET", url: "/", loggedDate: 0, ...overrides } as LoggedRequest);
};

const statusOf = (sections: DiffSection[], part: string): string | undefined => {
  return sections.find(section => section.part === part)?.status;
};

describe("NearMissDiff", () => {
  describe("method", () => {
    it("matches the same method and ANY", () => {
      expect(statusOf(NearMissDiff.of({ request: { method: "GET" } }, request({})), "Method")).toBe("match");
      expect(statusOf(NearMissDiff.of({ request: { method: "ANY" } }, request({})), "Method")).toBe("match");
    });

    it("shows expected and actual of another method", () => {
      const sections = NearMissDiff.of({ request: { method: "POST" } }, request({ method: "GET" }));

      expect(sections[0]).toEqual({ part: "Method", status: "mismatch", expected: "POST", actual: "GET" });
    });
  });

  describe("url", () => {
    const sectionFor = (pattern: object, url: string) =>
      NearMissDiff.of({ request: { method: "ANY", ...pattern } }, request({ url })).find(s => s.part === "URL");

    it("compares url with the whole url and urlPath with the path only", () => {
      expect(sectionFor({ url: "/a?b=1" }, "/a?b=1")?.status).toBe("match");
      expect(sectionFor({ url: "/a" }, "/a?b=1")?.status).toBe("mismatch");
      expect(sectionFor({ urlPath: "/a" }, "/a?b=1")?.status).toBe("match");
      expect(sectionFor({ urlPath: "/b" }, "/a")).toEqual({
        part: "URL",
        status: "mismatch",
        expected: 'urlPath equalTo "/b"',
        actual: "/a",
      });
    });

    it("needs a regex to match the whole url or path, like Java does", () => {
      expect(sectionFor({ urlPattern: "/a.*" }, "/abc?x")?.status).toBe("match");
      expect(sectionFor({ urlPattern: "/a" }, "/abc")?.status).toBe("mismatch");
      expect(sectionFor({ urlPathPattern: "/a/[0-9]+" }, "/a/12?x=1")?.status).toBe("match");
      expect(sectionFor({ urlPathPattern: "/a/[0-9]+" }, "/a/x")?.status).toBe("mismatch");
    });

    it("matches path templates segment by segment", () => {
      expect(sectionFor({ urlPathTemplate: "/users/{id}/orders" }, "/users/7/orders?x")?.status).toBe("match");
      expect(sectionFor({ urlPathTemplate: "/users/{id}/orders" }, "/users/7/8/orders")?.status).toBe("mismatch");
    });

    it("does not guess on regexes JavaScript cannot read", () => {
      expect(sectionFor({ urlPattern: "(?i)/A" }, "/a")?.status).toBe("unknown");
    });

    it("leaves out the url when the stub matches any url", () => {
      expect(sectionFor({}, "/a")).toBeUndefined();
    });
  });

  describe("headers", () => {
    it("checks each header of the stub, ignoring the case of its name", () => {
      const sections = NearMissDiff.of(
        {
          request: {
            method: "ANY",
            headers: {
              accept: { equalTo: "application/json" },
              "X-Id": { matches: "[0-9]+" },
              "X-Gone": { absent: true },
            },
          },
        },
        request({ headers: { Accept: "text/html", "X-Id": ["a", "42"] } })
      );

      expect(sections.find(s => s.part === 'Header "accept"')).toEqual({
        part: 'Header "accept"',
        status: "mismatch",
        expected: 'equalTo "application/json"',
        actual: "text/html",
      });
      expect(statusOf(sections, 'Header "X-Id"')).toBe("match");
      expect(statusOf(sections, 'Header "X-Gone"')).toBe("match");
    });

    it("reports a missing header as absent", () => {
      const section = NearMissDiff.of(
        { request: { method: "ANY", headers: { Accept: { contains: "json" } } } },
        request({ headers: {} })
      )[1];

      expect(section.status).toBe("mismatch");
      expect(section.actual).toBe("(absent)");
    });

    it("honours caseInsensitive, contains and doesNotContain", () => {
      const sections = NearMissDiff.of(
        {
          request: {
            method: "ANY",
            headers: {
              A: { equalTo: "YES", caseInsensitive: true },
              B: { contains: "ell" },
              C: { doesNotContain: "x" },
              D: { doesNotMatch: "[0-9]+" },
            },
          },
        },
        request({ headers: { A: "yes", B: "hello", C: "box", D: "12" } })
      );

      expect(sections.map(s => s.status)).toEqual(["match", "match", "match", "mismatch", "mismatch"]);
    });

    it("does not guess on matchers it does not know", () => {
      const sections = NearMissDiff.of(
        { request: { method: "ANY", headers: { A: { and: [{ contains: "a" }, { contains: "b" }] } } } },
        request({ headers: { A: "ab" } })
      );

      expect(sections[1].status).toBe("unknown");
    });
  });

  describe("query parameters", () => {
    it("checks the decoded values the journal parsed", () => {
      const sections = NearMissDiff.of(
        { request: { method: "ANY", queryParameters: { q: { equalTo: "a b" }, page: { equalTo: "2" } } } },
        request({
          url: "/s?q=a%20b&page=3",
          queryParams: { q: { key: "q", values: ["a b"] }, page: { key: "page", values: ["3"] } },
        })
      );

      expect(statusOf(sections, 'Query "q"')).toBe("match");
      expect(sections.find(s => s.part === 'Query "page"')).toEqual({
        part: 'Query "page"',
        status: "mismatch",
        expected: 'equalTo "2"',
        actual: "3",
      });
    });

    it("reads the query from the url when the journal sends no parsed parameters", () => {
      const sections = NearMissDiff.of(
        { request: { method: "ANY", queryParameters: { q: { equalTo: "a/b" } } } },
        request({ url: "/s?q=a%2Fb" })
      );

      expect(statusOf(sections, 'Query "q"')).toBe("match");
    });
  });

  describe("body", () => {
    it("compares equalToJson ignoring formatting and key order", () => {
      const sections = NearMissDiff.of(
        { request: { method: "ANY", bodyPatterns: [{ equalToJson: '{"a":1,"b":[1,2]}' }] } },
        request({ body: '{ "b": [1, 2], "a": 1 }' })
      );

      expect(statusOf(sections, "Body")).toBe("match");
    });

    it("shows a different JSON body as mismatch", () => {
      const sections = NearMissDiff.of(
        { request: { method: "ANY", bodyPatterns: [{ equalToJson: { a: 1 } }] } },
        request({ body: '{"a":2}' })
      );

      expect(sections[1]).toEqual({
        part: "Body",
        status: "mismatch",
        expected: 'equalToJson {"a":1}',
        actual: '{"a":2}',
      });
    });

    it("compares large numbers exactly and 1.0 like 1, as the server does", () => {
      const statusFor = (equalToJson: string, body: string) =>
        NearMissDiff.of({ request: { method: "ANY", bodyPatterns: [{ equalToJson }] } }, request({ body }))[1].status;

      expect(statusFor('{"id":12345678901234567890}', '{"id":12345678901234567891}')).toBe("mismatch");
      expect(statusFor('{"id":12345678901234567890}', '{"id":12345678901234567890}')).toBe("match");
      expect(statusFor('{"price":1.0}', '{"price":1}')).toBe("match");
    });

    it("takes a body that is no JSON as mismatch for equalToJson", () => {
      const sections = NearMissDiff.of(
        { request: { method: "ANY", bodyPatterns: [{ equalToJson: { a: 1 }, ignoreExtraElements: true }] } },
        request({ body: "hello" })
      );

      expect(sections[1].status).toBe("mismatch");
    });

    it("does not guess when JSON comparison is relaxed or uses placeholders", () => {
      const relaxed = NearMissDiff.of(
        { request: { method: "ANY", bodyPatterns: [{ equalToJson: { a: 1 }, ignoreExtraElements: true }] } },
        request({ body: '{"a":1,"b":2}' })
      );
      const placeholder = NearMissDiff.of(
        { request: { method: "ANY", bodyPatterns: [{ equalToJson: '{"a":"${json-unit.any-string}"}' }] } },
        request({ body: '{"a":"x"}' })
      );

      expect(relaxed[1].status).toBe("unknown");
      expect(placeholder[1].status).toBe("unknown");
    });

    it("knows that JSON paths and dates never match without a value", () => {
      const path = { expression: "$.a", absent: "(absent)" };
      const sections = NearMissDiff.of(
        {
          request: {
            queryParameters: { from: { before: "now" } },
            bodyPatterns: [{ matchesJsonPath: "$.a" }, { matchesJsonPath: path }],
          },
        },
        request({})
      );

      expect(sections.slice(1).map(s => s.status)).toEqual(["mismatch", "mismatch", "unknown"]);
    });

    it("checks string matchers against the body and leaves JSON paths to the server", () => {
      const sections = NearMissDiff.of(
        { request: { method: "ANY", bodyPatterns: [{ contains: "order" }, { matchesJsonPath: "$.a" }] } },
        request({ body: '{"order":1}' })
      );

      expect(sections.slice(1).map(s => s.status)).toEqual(["match", "unknown"]);
    });
  });

  describe("parts it cannot check", () => {
    it("lists scenario state, cookies and other matchers as unknown", () => {
      const sections = NearMissDiff.of(
        {
          scenarioName: "Checkout",
          requiredScenarioState: "Paid",
          request: { method: "ANY", basicAuthCredentials: { username: "u" }, customMatcher: { name: "m" } },
        },
        request({})
      );

      expect(sections.slice(1)).toEqual([
        { part: "Scenario", status: "unknown", expected: 'Checkout in state "Paid"', actual: "" },
        { part: "Basic auth", status: "unknown", expected: "basic auth credentials", actual: "" },
        { part: "Custom matcher", status: "unknown", expected: "m", actual: "" },
      ]);
    });
  });
});
