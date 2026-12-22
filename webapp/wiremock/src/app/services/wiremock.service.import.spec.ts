import { TestBed } from "@angular/core/testing";
import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";

import { WiremockService } from "./wiremock.service";
import { environment } from "../../environments/environment";
import { UtilService } from "./util.service";

describe("WiremockService import", () => {
  let service: WiremockService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [WiremockService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(WiremockService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it("posts the import request to /mappings/import", () => {
    const body = {
      mappings: [{ id: "a" }],
      importOptions: { duplicatePolicy: "OVERWRITE", deleteAllNotInImport: false },
    };
    let done = false;

    service.importMappings(body as any).subscribe(() => (done = true));

    const request = http.expectOne(environment.url + "mappings/import");
    expect(request.request.method).toBe("POST");
    expect(JSON.parse(request.request.body)).toEqual(body);
    request.flush(null);
    expect(done).toBeTrue();
  });
});

describe("WiremockService export", () => {
  let service: WiremockService;
  let http: HttpTestingController;
  let download: jasmine.Spy;

  const raw = (id: string) => ({ id, uuid: id, request: { url: "/" + id }, response: { status: 200 } });

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [WiremockService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(WiremockService);
    http = TestBed.inject(HttpTestingController);
    download = spyOn(UtilService, "downloadFileContent");
  });

  afterEach(() => http.verify());

  it("downloads all mappings as they come from the server in the import format", () => {
    let count: number | undefined;

    service.downloadMappings("all").subscribe(c => (count = c));
    http.expectOne(environment.url + "mappings").flush(JSON.stringify({ mappings: [raw("a"), raw("b")] }));

    expect(count).toBe(2);
    const [fileName, content] = download.calls.mostRecent().args;
    expect(fileName).toMatch(/^wiremock-mappings-all-\d{4}-\d{2}-\d{2}\.json$/);
    expect(JSON.parse(content as string)).toEqual({ mappings: [raw("a"), raw("b")] });
  });

  it("keeps the numbers of the mappings", () => {
    service.downloadMappings("all").subscribe();
    http.expectOne(environment.url + "mappings").flush('{"mappings":[{"response":{"jsonBody":[1.0]}}]}');

    expect(download.calls.mostRecent().args[1]).toContain("1.0");
  });

  it("downloads only the mappings with the given ids", () => {
    service.downloadMappings("team/a", ["b"]).subscribe();
    http.expectOne(environment.url + "mappings").flush(JSON.stringify({ mappings: [raw("a"), raw("b")] }));

    const [fileName, content] = download.calls.mostRecent().args;
    expect(fileName).toMatch(/^wiremock-mappings-team-a-/);
    expect(JSON.parse(content as string)).toEqual({ mappings: [raw("b")] });
  });
});
