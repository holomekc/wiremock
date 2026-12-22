import { RequestStubBuilder } from "./request-stub-builder";
import { LoggedRequest } from "../model/wiremock/logged-request";

const request = (overrides: Partial<LoggedRequest>): LoggedRequest => {
  return new LoggedRequest().deserialize({ method: "GET", url: "/", loggedDate: 0, ...overrides } as LoggedRequest);
};

const roundTrip = (json: string): any => {
  return JSON.parse(json);
};

describe("RequestStubBuilder", () => {
  describe("stubFor", () => {
    it("matches method and exact url path and answers 200 with an empty body", () => {
      const stub = RequestStubBuilder.stubFor(request({ method: "DELETE", url: "/orders/7" }));

      expect(stub).toEqual({
        request: { method: "DELETE", urlPath: "/orders/7" },
        response: { status: 200 },
        persistent: true,
      });
    });

    it("matches each query parameter with equalTo, taking the decoded values of the journal", () => {
      const stub = RequestStubBuilder.stubFor(
        request({
          url: "/search?q=a%20b&page=2",
          queryParams: { q: { key: "q", values: ["a b"] }, page: { key: "page", values: ["2"] } },
        })
      );

      expect(stub.request.urlPath).toBe("/search");
      expect(stub.request.queryParameters).toEqual({ q: { equalTo: "a b" }, page: { equalTo: "2" } });
    });

    it("matches all values of a repeated query parameter", () => {
      const stub = RequestStubBuilder.stubFor(
        request({ url: "/a?id=1&id=2", queryParams: { id: { key: "id", values: ["1", "2"] } } })
      );

      expect(stub.request.queryParameters).toEqual({ id: { hasExactly: [{ equalTo: "1" }, { equalTo: "2" }] } });
    });

    it("reads the query from the url when the journal sends no parsed parameters", () => {
      const stub = RequestStubBuilder.stubFor(request({ url: "/a?x=1&y=a%2Fb" }));

      expect(stub.request.queryParameters).toEqual({ x: { equalTo: "1" }, y: { equalTo: "a/b" } });
    });

    const bodyPatternsOf = (overrides: Partial<LoggedRequest>) =>
      RequestStubBuilder.stubFor(request({ method: "POST", ...overrides })).request.bodyPatterns;

    it("matches a body by what it is", () => {
      expect(bodyPatternsOf({ body: '{"a":[1,"x"]}' })).toEqual([{ equalToJson: { a: [1, "x"] } }]);
      expect(bodyPatternsOf({ body: " [1] " })).toEqual([{ equalToJson: [1] }]);
      expect(bodyPatternsOf({ body: "<a><b/></a>" })).toEqual([{ equalToXml: "<a><b/></a>" }]);
      expect(bodyPatternsOf({ body: "a=1" })).toEqual([{ equalTo: "a=1" }]);
      expect(bodyPatternsOf({ body: "42" })).toEqual([{ equalTo: "42" }]);
      expect(bodyPatternsOf({ body: "<a>" })).toEqual([{ equalTo: "<a>" }]);
      expect(bodyPatternsOf({ body: "{a" })).toEqual([{ equalTo: "{a" }]);
      expect(bodyPatternsOf({ body: "\uFFFDPNG", bodyAsBase64: "iVBO" })).toEqual([{ binaryEqualTo: "iVBO" }]);
    });

    it("matches no body when there is none, or when it is another one in every request", () => {
      const headers = { "content-Type": "multipart/form-data; boundary=x" };

      expect(bodyPatternsOf({ body: "" })).toBeUndefined();
      expect(bodyPatternsOf({})).toBeUndefined();
      expect(bodyPatternsOf({ body: "--x", headers })).toBeUndefined();
    });

    it("keeps the numbers of a JSON body as they are", () => {
      const body = '{"id":12345678901234567890}';

      const json = RequestStubBuilder.toJson(RequestStubBuilder.stubFor(request({ method: "POST", body })));

      expect(json).toContain("12345678901234567890");
    });
  });

  describe("toJson", () => {
    it("escapes quotes and backslashes instead of breaking the JSON", () => {
      const json = RequestStubBuilder.toJson(
        RequestStubBuilder.stubFor(request({ url: '/a"b\\c?q=x"y', queryParams: { q: { key: "q", values: ['x"y'] } } }))
      );

      const parsed = roundTrip(json);
      expect(parsed.request.urlPath).toBe('/a"b\\c');
      expect(parsed.request.queryParameters.q.equalTo).toBe('x"y');
    });
  });

  describe("soapStubFor", () => {
    const envelope =
      '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ws="http://ex.com/ws">' +
      "<soapenv:Body><ws:getOrder><id>1</id></ws:getOrder></soapenv:Body></soapenv:Envelope>";

    it("matches the SOAP operation by XPath with its namespaces and answers with XML", () => {
      const stub = RequestStubBuilder.soapStubFor(request({ method: "POST", url: "/ws", body: envelope }));

      expect(stub).toEqual({
        request: {
          method: "POST",
          urlPath: "/ws",
          bodyPatterns: [
            {
              matchesXPath: "/soapenv:Envelope/soapenv:Body/ws:getOrder",
              xPathNamespaces: { soapenv: "http://schemas.xmlsoap.org/soap/envelope/", ws: "http://ex.com/ws" },
            },
          ],
        },
        response: { status: 200, body: "", headers: { "Content-Type": "text/xml" } },
        persistent: true,
      });
    });

    it("names a self-closing SOAP operation without its slash", () => {
      const body =
        '<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><x:ping/></s:Body></s:Envelope>';

      const stub = RequestStubBuilder.soapStubFor(request({ method: "POST", url: "/ws", body }));

      expect(stub?.request.bodyPatterns?.[0].matchesXPath).toBe("/s:Envelope/s:Body/x:ping");
    });

    it("returns nothing for a body that is no SOAP envelope", () => {
      expect(RequestStubBuilder.soapStubFor(request({ method: "POST", body: "<a/>" }))).toBeUndefined();
      expect(RequestStubBuilder.soapStubFor(request({ method: "POST" }))).toBeUndefined();
    });
  });
});
