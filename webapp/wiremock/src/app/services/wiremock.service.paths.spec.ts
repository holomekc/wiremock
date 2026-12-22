import { TestBed } from "@angular/core/testing";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";

import { WiremockTestingModule } from "../testing/wiremock-testing.module";
import { WiremockService } from "./wiremock.service";

describe("WiremockService names in paths", () => {
  let service: WiremockService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [WiremockTestingModule], providers: [provideHttpClientTesting()] });
    service = TestBed.inject(WiremockService);
    http = TestBed.inject(HttpTestingController);
  });

  it("does not cut a file name, which would address another file", () => {
    service.deleteFile("dir/a#1?.json").subscribe();
    service.getFile("dir\\a%20b.json").subscribe();

    const urls = http.match(() => true).map(request => request.request.url.split("/files/").pop());
    expect(urls).toEqual(["dir/a%231%3F.json", "dir\\a%20b.json"]);
  });

  it("resets one scenario without a body", () => {
    service.resetScenario("a/b & c").subscribe();

    const request = http.expectOne(r => r.method === "PUT");
    expect(request.request.url).toContain("scenarios/a%2Fb & c/state");
    expect(request.request.body).toBeNull();
  });
});
