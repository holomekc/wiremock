import { ComponentFixture, TestBed } from "@angular/core/testing";
import { SimpleChange } from "@angular/core";
import { Subject, of, throwError } from "rxjs";

import { NearMissesComponent } from "./near-misses.component";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";
import { WiremockService } from "../../services/wiremock.service";
import { LoggedRequest } from "../../model/wiremock/logged-request";
import { NearMiss } from "../../model/wiremock/near-miss";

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

    expect(fixture.nativeElement.textContent).toContain("No stub comes close");
  });

  it("says so when the near misses cannot be loaded", () => {
    spyOn(wiremockService, "findNearMisses").and.returnValue(throwError(() => new Error("down")));

    select(request("r1"));

    expect(component.failed).toBeTrue();
    expect(fixture.nativeElement.textContent).toContain("Could not load near misses");
  });
});
