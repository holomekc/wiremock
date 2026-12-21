import { TestBed } from "@angular/core/testing";
import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";

import { WiremockService } from "./wiremock.service";
import { environment } from "../../environments/environment";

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
    const body = { mappings: [{ id: "a" }], importOptions: { duplicatePolicy: "OVERWRITE", deleteAllNotInImport: false } };
    let done = false;

    service.importMappings(body as any).subscribe(() => (done = true));

    const request = http.expectOne(environment.url + "mappings/import");
    expect(request.request.method).toBe("POST");
    expect(JSON.parse(request.request.body)).toEqual(body);
    request.flush(null);
    expect(done).toBeTrue();
  });
});
