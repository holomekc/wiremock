import { otherFields } from "./other-fields";

describe("otherFields", () => {
  it("is empty for a stub the form shows completely", () => {
    const stub = {
      id: "1",
      uuid: "1",
      name: "a",
      priority: 1,
      persistent: true,
      scenarioName: "s",
      requiredScenarioState: "x",
      newScenarioState: "y",
      request: { method: "GET", url: "/", headers: {}, queryParameters: {}, cookies: {}, bodyPatterns: [] },
      response: {
        status: 200,
        headers: {},
        jsonBody: null,
        bodyFileName: "f",
        fixedDelayMilliseconds: 1,
        proxyBaseUrl: "http://a",
        proxyUrlPrefixToRemove: "/",
        additionalProxyRequestHeaders: {},
        transformers: ["response-template"],
      },
      serveEventListeners: [{ name: "webhook", parameters: {} }],
      postServeActions: [],
      metadata: { "wiremock-gui": { folder: "/a", comment: "c" } },
    };

    expect(otherFields(stub)).toEqual({ request: [], response: [], stub: [] });
  });

  it("names every set field without a row", () => {
    const stub = {
      insertionIndex: 3,
      postServeActions: [{ name: "a" }],
      serveEventListeners: [{ name: "webhook" }, { name: "other" }],
      metadata: { mine: 1 },
      request: {
        host: { equalTo: "a" },
        basicAuth: { username: "u" },
        formParameters: { a: {} },
        pathParameters: { b: {} },
        customMatcher: { name: "c" },
        multipartPatterns: [{}],
        url: "/a",
        urlPattern: "/b",
        scheme: null,
      },
      response: { body: "a", jsonBody: { a: 1 }, fault: "EMPTY_RESPONSE", status: "200", transformers: ["x"] },
    };

    expect(otherFields(stub)).toEqual({
      request: [
        "host",
        "basicAuth",
        "formParameters",
        "pathParameters",
        "customMatcher",
        "multipartPatterns",
        "urlPattern",
      ],
      response: ["jsonBody", "fault", "status", "transformers"],
      stub: ["insertionIndex", "postServeActions", "serveEventListeners", "metadata"],
    });
  });

  it("names metadata of the gui it does not know and a request that is no object", () => {
    expect(otherFields({ metadata: { "wiremock-gui": { color: "red" } }, request: "x" }).stub).toEqual([
      "metadata",
      "request",
    ]);
  });
});
