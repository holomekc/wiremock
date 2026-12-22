import { HttpErrorResponse } from "@angular/common/http";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { of, Subject, throwError } from "rxjs";

import { ServeEvent } from "../../model/wiremock/serve-event";
import { RequestStubService } from "../../services/request-stub.service";
import { UtilService } from "../../services/util.service";
import { WiremockService } from "../../services/wiremock.service";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";
import { CurlPreviewComponent } from "../curl-preview/curl-preview.component";
import { RequestDetailComponent } from "./request-detail.component";

describe("RequestDetailComponent", () => {
  let fixture: ComponentFixture<RequestDetailComponent>;
  let service: WiremockService;
  let getMapping: jasmine.Spy<WiremockService["getMapping"]>;
  let findNearMisses: jasmine.Spy<WiremockService["findNearMisses"]>;
  let copied: string[];

  const event = (request: any = {}, overrides: any = {}): ServeEvent =>
    new ServeEvent().deserialize({
      id: "e1",
      request: { method: "GET", url: "/a", loggedDate: 0, headers: {}, ...request },
      response: { status: 200, headers: { "Content-Type": "text/plain" }, body: "done" },
      responseDefinition: {},
      stubMapping: { uuid: "m1", name: "Orders", request: {}, response: {} },
      wasMatched: true,
      ...overrides,
    } as any);
  const noMatch = (request: any = {}) =>
    event(request, { id: "e2", wasMatched: false, response: { status: 404, body: "" } });

  const show = (selected?: ServeEvent) => {
    fixture.componentRef.setInput("event", selected);
    fixture.detectChanges();
  };
  const root = (): HTMLElement => fixture.nativeElement;
  const text = (selector: string) => root().querySelector(selector)?.textContent?.replace(/\s+/g, " ").trim() ?? "";
  const button = (label: string) =>
    Array.from(root().querySelectorAll("button")).find(b => b.textContent?.trim() === label)!;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [WiremockTestingModule] }).compileComponents();
    service = TestBed.inject(WiremockService);
    getMapping = spyOn(service, "getMapping").and.returnValue(of({} as any));
    findNearMisses = spyOn(service, "findNearMisses").and.returnValue(of([]));
    copied = [];
    spyOn(UtilService, "copyToClipboard").and.callFake((value: string) => {
      copied.push(value);
      return true;
    });
    fixture = TestBed.createComponent(RequestDetailComponent);
  });

  it("shows the differences of an unmatched request before the request and the response", () => {
    show(noMatch());

    expect(text(".wmRequestState")).toContain("No match");
    const headings = Array.from(root().querySelectorAll("wm-band")).map(band => band.textContent?.trim());
    expect(headings[0]).toContain("Differences");
    expect(headings[1]).toContain("Request");
    expect(headings[2]).toContain("Response");
    expect(getMapping).not.toHaveBeenCalled();
  });

  it("shows the differences as soon as the server answers", () => {
    const nearMisses = new Subject<any[]>();
    findNearMisses.and.returnValue(nearMisses);
    show(noMatch());

    nearMisses.next([]);
    fixture.detectChanges();

    expect(text("wm-near-misses")).toContain("No mapping comes close");
  });

  it("links a matched request to its mapping", () => {
    show(event());

    expect(text(".wmRequestState")).toContain("Matched");
    expect(root().querySelector("wm-near-misses")).toBeNull();
    const link = root().querySelector<HTMLAnchorElement>(".wmRequestMapping a")!;
    expect(link.textContent).toBe("Orders");
    expect(link.getAttribute("href")).toBe("/mappings?active=m1");
  });

  it("says so when the mapping is gone", () => {
    getMapping.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));

    show(event());
    fixture.detectChanges();

    expect(text(".wmRequestMapping")).toMatch(/^Mapping\s*Orders deleted$/);
    expect(root().querySelector(".wmRequestMapping a")).toBeNull();
  });

  it("keeps the link when the mapping cannot be checked", () => {
    getMapping.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));

    show(event());
    fixture.detectChanges();

    expect(getMapping).toHaveBeenCalledOnceWith("m1");
    expect(root().querySelector(".wmRequestMapping a")).not.toBeNull();
  });

  it("shows a request the browser proxy passed through without a mapping", () => {
    show(event({}, { stubMapping: undefined }));

    expect(text(".wmRequestState")).toContain("Passed through");
    expect(root().querySelector(".wmRequestMapping")).toBeNull();
    expect(root().querySelector("wm-near-misses")).toBeNull();
  });

  it("shows query, headers, cookies and form fields of the request", () => {
    show(
      event({
        url: "/a?tag=x&tag=y%20z",
        headers: { "content-type": "application/x-www-form-urlencoded; charset=UTF-8" },
        cookies: { sid: "1" },
        body: "city=K%C3%B6ln",
      })
    );

    const request = text("#wmRequest");
    expect(request).toMatch(/Query tag\s*x y z/);
    expect(request).toMatch(/Cookie sid\s*1/);
    expect(request).toMatch(/Form city\s*Köln/);
    expect(request).toContain("content-type");
  });

  it("shows the timing only if the server sent it", () => {
    show(event({}, { timing: { addedDelay: 20, totalTime: 31 } }));
    expect(text("#wmTiming")).toBe("31 ms");
    expect(text("#wmResponse")).toMatch(/Delay\s*20 ms/);

    show(event({}, { id: "e3" }));
    expect(root().querySelector("#wmTiming")).toBeNull();
  });

  it("downloads the body file of the response", () => {
    const download = spyOn(service, "downloadFile").and.returnValue(of(undefined as any));
    show(event({}, { responseDefinition: { bodyFileName: "a/b.json" } }));

    root().querySelector<HTMLButtonElement>('[aria-label="Download a/b.json"]')!.click();

    expect(download).toHaveBeenCalledOnceWith("a/b.json");
  });

  it("shows the raw event as JSON", () => {
    show(event());

    button("JSON").click();
    fixture.detectChanges();

    expect(root().querySelector("wm-code-entry")).not.toBeNull();
    expect(root().querySelector("#wmRequest")).toBeNull();
  });

  it("creates a mapping from any request, with the JSON body only when asked to", () => {
    const create = spyOn(TestBed.inject(RequestStubService), "createAndOpen");
    for (const selected of [event(), noMatch({ method: "POST", body: "{}" })]) {
      show(selected);
      button("Create mapping").click();
      expect(create.calls.mostRecent().args).toEqual([selected.request, { includeJsonBody: false }]);
    }

    button("Match JSON body").click();
    button("Create mapping").click();
    expect(create.calls.mostRecent().args[1]).toEqual({ includeJsonBody: true });
  });

  it("treats creating a mapping as a write action", () => {
    show(event());

    for (const b of [button("Create mapping"), root().querySelector('[aria-label="Create mapping options"]')!]) {
      expect(b.hasAttribute("wmWriteAction")).withContext(b.outerHTML).toBeTrue();
    }
  });

  it("copies a mapping template that stays valid JSON for urls with quotes", () => {
    show(noMatch({ url: '/say"hi"?q=a\\b' }));

    button("Request").click();

    const stub = JSON.parse(copied[0]);
    expect(stub.request.urlPath).toBe('/say"hi"');
    expect(stub.request.queryParameters.q.equalTo).toBe("a\\b");
  });

  it("copies a SOAP template that stays valid JSON, only for SOAP requests", () => {
    show(noMatch());
    expect(button("SOAP").disabled).toBeTrue();

    const body =
      '<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" xmlns:x="urn:a&quot;b">' +
      "<s:Body><x:op/></s:Body></s:Envelope>";
    show(noMatch({ method: "POST", url: "/ws", body }));
    button("SOAP").click();

    expect(JSON.parse(copied[0]).request.bodyPatterns[0].matchesXPath).toBe("/s:Envelope/s:Body/x:op");
  });

  it("copies and edits the cURL command", () => {
    const modal = { componentInstance: {} as CurlPreviewComponent };
    const open = spyOn(TestBed.inject(NgbModal), "open").and.returnValue(modal as any);
    show(event({ absoluteUrl: "http://localhost/a" }));

    button("cURL").click();
    expect(copied[0]).toContain("curl");
    expect(copied[0]).toContain("http://localhost/a");

    button("Edit cURL").click();
    expect(open.calls.mostRecent().args[0]).toBe(CurlPreviewComponent);
    expect(modal.componentInstance.curl).toBeTruthy();
  });

  it("keeps the head without a request, for the way back to the list", () => {
    show(undefined);

    expect(root().querySelector("wm-detail-head")).not.toBeNull();
    expect(root().querySelector("wm-band")).toBeNull();
  });

  it("keeps the scroll place while the same request is shown and starts at the top for another", () => {
    show(event());
    const scroll = root().querySelector(".wmScroll");

    show(event({}, { timing: { totalTime: 5 } }));
    expect(root().querySelector(".wmScroll")).toBe(scroll);

    show(event({}, { id: "e9" }));
    expect(root().querySelector(".wmScroll")).not.toBe(scroll);
  });
});
