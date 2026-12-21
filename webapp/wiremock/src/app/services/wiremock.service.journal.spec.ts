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
    const nearMisses: NearMiss[] = [{ request: {}, stubMapping: { id: "s1" }, matchResult: { distance: 0.1 } }];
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
    request.flush({ nearMisses });

    expect(emitted).toEqual(nearMisses);
  });
});
