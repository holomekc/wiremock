import { TestBed } from "@angular/core/testing";
import { provideHttpClient, withXhr } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";

import { WiremockService } from "./wiremock.service";
import { environment } from "../../environments/environment";
import { LoggedRequest } from "../model/wiremock/logged-request";
import { NearMiss } from "../model/wiremock/near-miss";

describe("WiremockService journal", () => {
  let service: WiremockService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [WiremockService, provideHttpClient(withXhr()), provideHttpClientTesting()],
    });
    service = TestBed.inject(WiremockService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it("counts the unmatched requests without loading them", () => {
    let count: number | undefined;

    service.getUnmatchedCount().subscribe(result => (count = result));

    const request = http.expectOne(r => r.url === environment.url + "requests");
    expect(request.request.params.get("unmatched")).toBe("true");
    expect(request.request.params.get("limit")).toBe("1");
    request.flush({ requests: [], meta: { total: 42 }, requestJournalDisabled: false });
    expect(count).toBe(42);
  });

  it("asks the server for the near misses of a logged request", () => {
    const journalJson = {
      id: "r1",
      url: "/a?x=1",
      absoluteUrl: "http://localhost/a?x=1",
      method: "POST",
      clientIp: "127.0.0.1",
      headers: { Accept: "*/*" },
      cookies: {},
      body: "{}",
      bodyAsBase64: "e30=",
      loggedDate: 1700000000000,
      browserProxyRequest: false,
      protocol: "HTTP/1.1",
      queryParams: { x: { key: "x", values: ["1"] } },
    };
    const nearMisses = '[{"request":{},"stubMapping":{"id":"s1","n":1.0},"matchResult":{"distance":0.1}}]';
    let emitted: NearMiss[] | undefined;

    service.findNearMisses(new LoggedRequest().deserialize(journalJson as any)).subscribe(result => (emitted = result));

    const request = http.expectOne(environment.url + "near-misses/request");
    expect(request.request.method).toBe("POST");
    const sent = JSON.parse(request.request.body);
    expect(sent.url).toBe("/a?x=1");
    expect(sent.method).toBe("POST");
    expect(sent.headers).toEqual({ Accept: "*/*" });
    expect(sent.bodyAsBase64).toBe("e30=");
    expect(sent.loggedDate).toBe(1700000000000);
    expect(sent.date).toBeUndefined();
    request.flush(`{"nearMisses":${nearMisses}}`);

    expect(JSON.stringify(emitted)).toBe(nearMisses);
  });

  it("asks the server only for matched requests logged after since", () => {
    service.getRequests(200, new Date("2026-12-21T11:45:00.000Z")).subscribe();

    const request = http.expectOne(req => req.url === environment.url + "requests");
    expect(request.request.params.get("limit")).toBe("200");
    expect(request.request.params.get("since")).toBe("2026-12-21T11:45:00.000Z");
    request.flush({ requests: [] });
  });

  it("asks the server only for unmatched requests logged after since and keeps the journal total", () => {
    let emitted: any;
    service.getRequests(undefined, new Date("2026-12-21T11:45:00.000Z"), true).subscribe(result => (emitted = result));

    const request = http.expectOne(req => req.url === environment.url + "requests");
    expect(request.request.params.get("unmatched")).toBe("true");
    expect(request.request.params.has("limit")).toBeFalse();
    expect(request.request.params.get("since")).toBe("2026-12-21T11:45:00.000Z");
    request.flush({ requests: [{ request: { url: "/a" } }], meta: { total: 42 }, requestJournalDisabled: false });

    expect(emitted.meta).toEqual({ total: 42 });
  });

  it("loads a single request without a retry", () => {
    let status: number | undefined;
    service.getRequest("e1").subscribe({ error: err => (status = err.status) });

    http.expectOne(environment.url + "requests/e1").flush("", { status: 404, statusText: "Not Found" });

    expect(status).toBe(404);
  });
});
