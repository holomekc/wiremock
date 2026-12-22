import { ComponentFixture, TestBed } from "@angular/core/testing";
import { SimpleChange } from "@angular/core";
import { Subject, of, throwError } from "rxjs";

import { NearMissesComponent } from "./near-misses.component";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";
import { WiremockService } from "../../services/wiremock.service";
import { LoggedRequest } from "../../model/wiremock/logged-request";
import { NearMiss } from "../../model/wiremock/near-miss";
import { parseJson } from "../../model/json-number";

describe("NearMissesComponent", () => {
  let fixture: ComponentFixture<NearMissesComponent>;
  let component: NearMissesComponent;
  let wiremockService: WiremockService;

  const request = (id: string, overrides: Partial<LoggedRequest> = {}): LoggedRequest => {
    return new LoggedRequest().deserialize({ id, method: "GET", url: "/orders", loggedDate: 0, ...overrides } as any);
  };

  const nearMisses: NearMiss[] = [
    {
      request: {},
      stubMapping: { id: "s1", name: "Orders", request: { method: "POST", urlPath: "/orders" } },
      matchResult: { distance: 0.12345 },
    },
    {
      request: {},
      stubMapping: { id: "s2", request: { method: "GET", urlPath: "/other" } },
      matchResult: { distance: 0.5 },
    },
  ];

  const select = (selected: LoggedRequest | undefined) => {
    const previous = component.request;
    component.request = selected;
    component.ngOnChanges({ request: new SimpleChange(previous, selected, previous === undefined) });
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [WiremockTestingModule] }).compileComponents();
    wiremockService = TestBed.inject(WiremockService);
    fixture = TestBed.createComponent(NearMissesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("loads the near misses of the selected request and explains what differs", () => {
    spyOn(wiremockService, "findNearMisses").and.returnValue(of(nearMisses));

    select(request("r1"));

    expect(wiremockService.findNearMisses).toHaveBeenCalledTimes(1);
    expect(component.nearMisses?.length).toBe(2);
    const first = component.nearMisses![0];
    expect(first.stubId).toBe("s1");
    expect(first.title).toBe("Orders");
    expect(first.distance).toBe(0.12345);
    expect(first.differences.map(d => d.part)).toEqual(["Method"]);
    expect(first.matching).toEqual(["URL"]);
    expect(component.nearMisses![1].title).toBe("GET /other");

    const text = fixture.nativeElement.textContent;
    expect(text).toContain("Orders");
    expect(text).toContain("0.12");
    expect(text).toContain("POST");
    const link: HTMLAnchorElement = fixture.nativeElement.querySelector("a.wmNearMissStub");
    expect(link.getAttribute("href")).toContain("/mappings?active=s1");
  });

  it("shows the numbers as they are written", async () => {
    const stub = '{"id":"s1","request":{"bodyPatterns":[{"equalToJson":{"id":9007199254740993}}]}}';
    spyOn(wiremockService, "findNearMisses").and.returnValue(
      of(parseJson(`[{"request":{},"stubMapping":${stub},"matchResult":{"distance":1.0}}]`))
    );

    select(request("r1", { body: '{"id":9007199254740995}' }));
    // highlight.js loads and colours asynchronously
    await new Promise(resolve => setTimeout(resolve, 100));
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain("9007199254740993");
    expect(text).toContain("9007199254740995");
    expect(text).toContain("distance 1.00");
  });

  it("shows expected above received and opens the other near misses on demand", () => {
    spyOn(wiremockService, "findNearMisses").and.returnValue(of(nearMisses));
    select(request("r1"));
    const root: HTMLElement = fixture.nativeElement;

    const facts = Array.from(root.querySelectorAll(".wmDifference wm-fact")).map(f => f.textContent?.trim());
    expect(facts.length).toBe(2);
    expect(facts[0]).toMatch(/^Expected\s*POST$/);
    expect(facts[1]).toMatch(/^Received\s*GET$/);

    root.querySelector<HTMLButtonElement>("button.wmNearMissToggle")!.click();
    fixture.detectChanges();
    expect(root.querySelectorAll(".wmDifference").length).toBe(2);
    expect(root.querySelector(".wmOtherNearMiss a")!.getAttribute("href")).toContain("/mappings?active=s2");
  });

  it("formats an expected JSON body and the received one", () => {
    const pattern = { method: "GET", urlPath: "/orders", bodyPatterns: [{ equalToJson: '{"a":1}' }] };
    spyOn(wiremockService, "findNearMisses").and.returnValue(
      of([{ request: {}, stubMapping: { id: "s1", request: pattern }, matchResult: { distance: 0.1 } }])
    );

    select(request("r1", { body: '{"a":2}' }));

    const difference = component.nearMisses![0].differences[0];
    expect(difference.expectedBody).toEqual({ operator: "equalToJson", text: '{"a":1}' });
    expect(fixture.nativeElement.querySelectorAll(".wmDifference wm-request-body").length).toBe(2);
  });

  it("does not reload when the journal reloads with the same request selected", () => {
    spyOn(wiremockService, "findNearMisses").and.returnValue(of(nearMisses));

    select(request("r1"));
    select(request("r1"));
    expect(wiremockService.findNearMisses).toHaveBeenCalledTimes(1);

    select(request("r2"));
    expect(wiremockService.findNearMisses).toHaveBeenCalledTimes(2);
  });

  it("reloads on demand, for example after a stub was changed", () => {
    spyOn(wiremockService, "findNearMisses").and.returnValue(of(nearMisses));
    select(request("r1"));

    component.refresh();

    expect(wiremockService.findNearMisses).toHaveBeenCalledTimes(2);
  });

  it("ignores the answer for a request that is no longer selected", () => {
    const slow = new Subject<NearMiss[]>();
    spyOn(wiremockService, "findNearMisses").and.returnValues(slow, of([]));

    select(request("r1"));
    select(request("r2"));
    slow.next(nearMisses);

    expect(component.nearMisses).toEqual([]);
  });

  it("says so when no stub comes close", () => {
    spyOn(wiremockService, "findNearMisses").and.returnValue(of([]));

    select(request("r1"));

    expect(fixture.nativeElement.textContent).toContain("No mapping comes close");
  });

  it("says so when the near misses cannot be loaded", () => {
    spyOn(wiremockService, "findNearMisses").and.returnValue(throwError(() => new Error("down")));

    select(request("r1"));

    expect(component.failed).toBeTrue();
    expect(fixture.nativeElement.textContent).toContain("Could not load");
  });
});
