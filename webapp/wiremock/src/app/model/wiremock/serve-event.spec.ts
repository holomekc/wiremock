import { ServeEvent } from "./serve-event";
import { GetServeEventsResult } from "./get-serve-events-result";

// Journal entry as WireMock returns it for a browser-proxied request that no stub matched and that was passed
// through to the real destination (--enable-browser-proxying): wasMatched is true but there is no stubMapping.
const passThroughEntry = (): any => ({
  id: "c0ffee00-0000-4000-8000-000000000001",
  request: {
    url: "/path",
    absoluteUrl: "http://example.com/path",
    method: "GET",
    clientIp: "127.0.0.1",
    headers: { Host: "example.com" },
    cookies: {},
    browserProxyRequest: true,
    loggedDate: 1734739200000,
    body: "",
  },
  responseDefinition: { status: 200 },
  response: { status: 200, headers: {}, body: "real response" },
  wasMatched: true,
});

const stubbedEntry = (): any => ({
  id: "c0ffee00-0000-4000-8000-000000000002",
  request: {
    url: "/stubbed",
    absoluteUrl: "http://localhost:8080/stubbed",
    method: "GET",
    clientIp: "127.0.0.1",
    headers: {},
    cookies: {},
    browserProxyRequest: false,
    loggedDate: 1734739200000,
    body: "",
  },
  stubMapping: {
    uuid: "5a1b2c3d-0000-4000-8000-000000000003",
    name: "my stub",
    persistent: true,
    priority: 1,
    request: { method: "GET", url: "/stubbed" },
    response: { status: 200, body: "stubbed" },
  },
  responseDefinition: { status: 200, body: "stubbed" },
  response: { status: 200, headers: {}, body: "stubbed" },
  wasMatched: true,
});

describe("ServeEvent", () => {
  describe("matched by a stub", () => {
    it("keeps the stub mapping", () => {
      const event = new ServeEvent().deserialize(stubbedEntry());

      expect(event.stubMapping?.uuid).toBe("5a1b2c3d-0000-4000-8000-000000000003");
      expect(event.isPassThrough()).toBeFalse();
      expect(event.getTitle()).toBe("my stub");
      expect(event.getSubtitle()).toBe("method=GET, status=200, url=/stubbed");
      expect(event.isPersistent()).toBeTrue();
      expect(event.isHighPrio()).toBeTrue();
      expect(event.isLowPrio()).toBeFalse();
    });
  });

  describe("passed through the browser proxy (wasMatched without stubMapping)", () => {
    it("deserializes without a stub mapping", () => {
      const event = new ServeEvent().deserialize(passThroughEntry());

      expect(event.stubMapping).toBeUndefined();
      expect(event.wasMatched).toBeTrue();
      expect(event.request.absoluteUrl).toBe("http://example.com/path");
    });

    it("also accepts an explicit null stubMapping", () => {
      const entry = passThroughEntry();
      entry.stubMapping = null;

      const event = new ServeEvent().deserialize(entry);

      expect(event.stubMapping).toBeUndefined();
      expect(event.isPassThrough()).toBeTrue();
    });

    it("is rendered as a pass-through list item", () => {
      const event = new ServeEvent().deserialize(passThroughEntry());

      expect(event.isPassThrough()).toBeTrue();
      expect(event.getTitle()).toBe("/path");
      expect(event.getSubtitle()).toBe("method=GET, status=200, passed through");
      expect(event.isPersistent()).toBeFalse();
      expect(event.isHighPrio()).toBeFalse();
      expect(event.isLowPrio()).toBeFalse();
      expect(event.hasFile()).toBeFalse();
      expect(JSON.parse(event.getCode()).stubMapping).toBeUndefined();
    });
  });

  describe("without a match", () => {
    // the server sends a placeholder mapping with a random id for them
    const unmatchedEntry = (): any => ({ ...stubbedEntry(), wasMatched: false, response: { status: 404 } });

    it("has no mapping and is no pass-through", () => {
      const event = new ServeEvent().deserialize(unmatchedEntry());

      expect(event.isUnmatched()).toBeTrue();
      expect(event.stubMapping).toBeUndefined();
      expect(event.isPassThrough()).toBeFalse();
      expect(event.getSummary().noMatch).toBeTrue();
    });

    it("gives the request the id of the event, which stays the same across reloads", () => {
      expect(new ServeEvent().deserialize(unmatchedEntry()).request.getId()).toBe(unmatchedEntry().id);
    });
  });
});

describe("GetServeEventsResult", () => {
  it("keeps all matched entries when one of them passed through the browser proxy", () => {
    const result = new GetServeEventsResult().deserialize({
      requests: [stubbedEntry(), passThroughEntry()],
      meta: { total: 2 },
      requestJournalDisabled: false,
    } as any);

    expect(result.requests.length).toBe(2);
    expect(result.requests[0].isPassThrough()).toBeFalse();
    expect(result.requests[1].isPassThrough()).toBeTrue();
  });

  it("reuses known events until the server completes them", () => {
    const load = (timing: any, known?: any) =>
      new GetServeEventsResult().deserialize({ requests: [{ ...stubbedEntry(), timing }] } as any, known).requests[0];
    const first = load({ totalTime: null });
    const known = new Map([[first.id, first]]);

    expect(load({ totalTime: null }, known)).toBe(first);
    expect(load({ totalTime: 12 }, known)).not.toBe(first);
    expect(load({ totalTime: 12 }, known).timing?.totalTime).toBe(12);
  });
});
