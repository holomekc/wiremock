import { ComponentFixture, TestBed } from "@angular/core/testing";
import { NO_ERRORS_SCHEMA } from "@angular/core";
import { provideRouter } from "@angular/router";

import { SeparatedComponent } from "./separated.component";
import { WiremockService } from "../../services/wiremock.service";
import { ServeEvent } from "../../model/wiremock/serve-event";
import { KeysPipe } from "../../pipes/keys.pipe";
import { IsNoObjectPipe } from "../../pipes/is-no-object.pipe";
import { IsObjectPipe } from "../../pipes/is-object.pipe";
import { CapitalizeFirstPipe } from "../../pipes/capitalize-first.pipe";

const serveEvent = (stubMapping?: any): ServeEvent =>
  new ServeEvent().deserialize({
    id: "c0ffee00-0000-4000-8000-000000000001",
    request: {
      url: "/path",
      absoluteUrl: "http://example.com/path",
      method: "GET",
      headers: {},
      cookies: {},
      browserProxyRequest: true,
      loggedDate: 1734739200000,
      body: "",
    },
    stubMapping: stubMapping,
    responseDefinition: { status: 200 },
    response: { status: 200, headers: {}, body: "" },
    wasMatched: true,
  } as any);

describe("SeparatedComponent with serve events", () => {
  let fixture: ComponentFixture<SeparatedComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [SeparatedComponent, KeysPipe, IsNoObjectPipe, IsObjectPipe, CapitalizeFirstPipe],
      providers: [provideRouter([]), { provide: WiremockService, useValue: {} }],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    fixture = TestBed.createComponent(SeparatedComponent);
  });

  const render = (event: ServeEvent): HTMLElement => {
    fixture.componentRef.setInput("activeItem", event);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector("#wmSeparatedStubMapping");
  };

  it("links to the stub mapping that served the request", () => {
    const cell = render(serveEvent({ uuid: "5a1b2c3d-0000-4000-8000-000000000003", request: {}, response: {} }));

    const link = cell.querySelector("a.wmStubMappingLink");
    expect(link?.textContent?.trim()).toBe("5a1b2c3d-0000-4000-8000-000000000003");
  });

  it("shows a request that passed through the browser proxy without a stub mapping link", () => {
    const cell = render(serveEvent(undefined));

    expect(cell.querySelector("a.wmStubMappingLink")).toBeNull();
    expect(cell.textContent).toContain("passed through");
  });
});
