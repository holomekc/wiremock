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

  it("encodes each folder and name of a file", () => {
    service.deleteFile("dir/a#1?.json").subscribe();
    service.getFile("dir\\a%20b.json").subscribe();
    service.getFileData("ä b/c+d.json").subscribe();
    service.uploadFileByData("x", "a@b.json").subscribe();

    const urls = http.match(() => true).map(request => request.request.url.split("/files/").pop());
    expect(urls).toEqual(["dir/a%231%3F.json", "dir%5Ca%2520b.json", "%C3%A4%20b/c%2Bd.json", "a%40b.json"]);
  });

  it("resets one scenario without a body", () => {
    service.resetScenario("a/b & c").subscribe();

    const request = http.expectOne(r => r.method === "PUT");
    expect(request.request.url).toContain("scenarios/a%2Fb%20%26%20c/state");
    expect(request.request.body).toBeNull();
  });

  it("sets the state of a scenario by its encoded name", () => {
    service.setScenario("50% über", "two").subscribe();

    const request = http.expectOne(r => r.method === "PUT");
    expect(request.request.url).toContain("scenarios/50%25%20%C3%BCber/state");
  });
});
