import { ComponentFixture, TestBed, fakeAsync, tick } from "@angular/core/testing";
import { SimpleChange } from "@angular/core";

import { JournalFilterComponent } from "./journal-filter.component";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";
import { JournalFilter } from "../../model/journal-filter";

describe("JournalFilterComponent", () => {
  let fixture: ComponentFixture<JournalFilterComponent>;
  let component: JournalFilterComponent;
  let emitted: JournalFilter[];

  const setFilter = (filter: JournalFilter) => {
    const previous = component.filter;
    component.filter = filter;
    component.ngOnChanges({ filter: new SimpleChange(previous, filter, false) });
    fixture.detectChanges();
  };

  const element = <T extends HTMLElement>(selector: string): T => {
    return fixture.nativeElement.querySelector(selector);
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [WiremockTestingModule] }).compileComponents();
    fixture = TestBed.createComponent(JournalFilterComponent);
    component = fixture.componentInstance;
    emitted = [];
    component.filterChange.subscribe(filter => emitted.push(filter));
    fixture.detectChanges();
  });

  it("shows the filter it gets", () => {
    setFilter(new JournalFilter({ methods: ["GET", "POST"], status: "5xx", since: "15m", url: "/a", urlRegex: true }));

    expect(component.methodsLabel()).toBe("GET, POST");
    expect(component.status).toBe("5xx");
    expect(component.sinceChoice).toBe("15m");
    expect(component.url).toBe("/a");
    expect(component.urlRegex).toBeTrue();
  });

  it("emits the methods when one is toggled", () => {
    setFilter(new JournalFilter({ methods: ["GET"] }));

    component.toggleMethod("DELETE");

    expect(emitted[0].methods).toEqual(["GET", "DELETE"]);
    component.toggleMethod("GET");
    expect(emitted[1].methods).toEqual(["DELETE"]);
  });

  it("emits a relative since right away and a custom one as ISO date", () => {
    component.changeSince("60m");
    expect(emitted[0].since).toBe("60m");

    component.changeSince("custom");
    expect(emitted.length).toBe(1);
    component.changeCustomSince("2026-12-21T10:30");
    expect(emitted[1].since).toBe(new Date("2026-12-21T10:30").toISOString());
  });

  it("waits until typing pauses before it emits url and status", fakeAsync(() => {
    component.changeUrl("/or");
    component.changeUrl("/orders");
    component.changeStatus("4xx");
    tick(100);
    expect(emitted.length).toBe(0);

    tick(300);
    expect(emitted.length).toBe(1);
    expect(emitted[0].url).toBe("/orders");
    expect(emitted[0].status).toBe("4xx");
  }));

  it("resets all filters", () => {
    setFilter(new JournalFilter({ methods: ["GET"], url: "/a" }));

    element<HTMLButtonElement>("button.wmJournalFilterReset").click();

    expect(emitted[0].isActive()).toBeFalse();
  });

  it("flags a broken regex", () => {
    setFilter(new JournalFilter({ url: "(", urlRegex: true }));

    expect(element<HTMLInputElement>("input.wmJournalFilterUrl").classList).toContain("is-invalid");
  });

  it("hides the status filter where there is no status", () => {
    component.showStatus = false;
    fixture.detectChanges();

    expect(element("input.wmJournalFilterStatus")).toBeNull();
  });

  it("tells how many requests are shown of the loaded ones and of the journal", () => {
    component.shown = 3;
    component.loaded = 200;
    component.total = 5000;
    fixture.detectChanges();

    expect(element(".wmJournalFilterCount").textContent?.replace(/\s+/g, " ").trim()).toBe(
      "3 of 200 loaded · 5000 in journal"
    );
  });
});
