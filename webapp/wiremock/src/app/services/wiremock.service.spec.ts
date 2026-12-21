import { TestBed, inject } from "@angular/core/testing";
import { provideHttpClient } from "@angular/common/http";
import { provideHttpClientTesting } from "@angular/common/http/testing";

import { WiremockService } from "./wiremock.service";

describe("WiremockService", () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [WiremockService, provideHttpClient(), provideHttpClientTesting()],
    });
  });

  it("should ...", inject([WiremockService], (service: WiremockService) => {
    expect(service).toBeTruthy();
  }));
});
