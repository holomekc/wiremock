import "@angular/localize/init";
import { HttpErrorResponse } from "@angular/common/http";
import { fakeAsync, flush, TestBed, tick } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { NEVER, of as now, Subject, throwError } from "rxjs";
import { delay, switchMap } from "rxjs/operators";

import { routes } from "../../app-routing.module";
import { JournalFilter } from "../../model/journal-filter";
import { AutoRefreshService } from "../../services/auto-refresh.service";
import { WebSocketService } from "../../services/web-socket.service";
import { WiremockService } from "../../services/wiremock.service";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";
import { RequestsComponent } from "./requests.component";

const event = (id: string, method: string, url: string, status: number, wasMatched = true): any => ({
  id,
  request: { method, url, loggedDate: Date.now(), headers: {} },
  response: { status },
  responseDefinition: {},
  stubMapping: { uuid: "m" + id, request: {}, response: {} },
  wasMatched,
});

const JOURNAL = [
  event("1", "GET", "/orders/1", 200),
  event("2", "POST", "/orders", 201),
  event("3", "POST", "/orders", 500),
  event("4", "GET", "/users", 404, false),
  event("5", "POST", "/users", 404, false),
];

/** Like the server: never at once. */
const of = <T>(value: T) => now(value).pipe(delay(0));
const failing = (error: { status: number; error?: object }) =>
  of(0).pipe(switchMap(() => throwError(() => new HttpErrorResponse(error))));

describe("RequestsComponent", () => {
  let harness: RouterTestingHarness;
  let component: RequestsComponent;
  let getRequests: jasmine.Spy<WiremockService["getRequests"]>;
  let getRequest: jasmine.Spy<WiremockService["getRequest"]>;
  let matched: Subject<any>;
  let unmatched: Subject<any>;

  const answer = (requests: any[], total = requests.length): any => ({
    requests,
    meta: { total },
    requestJournalDisabled: false,
  });

  beforeEach(async () => {
    const pages = routes[0].children!.filter(route => /matched|requests/.test(route.path!));
    await TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
      providers: [provideRouter(pages)],
    }).compileComponents();
    const service = TestBed.inject(WiremockService);
    getRequests = spyOn(service, "getRequests").and.callFake((limit, since, onlyUnmatched) =>
      of(answer(JOURNAL.filter(e => !onlyUnmatched || !e.wasMatched).slice(0, limit), 9))
    );
    getRequest = spyOn(service, "getRequest").and.returnValue(NEVER);
    spyOn(service, "findNearMisses").and.returnValue(of([]));
    spyOn(service, "getMapping").and.returnValue(NEVER);
    matched = new Subject();
    unmatched = new Subject();
    spyOn(TestBed.inject(WebSocketService), "observe").and.callFake(key =>
      key === "matched" ? matched : key === "unmatched" ? unmatched : NEVER
    );
  });

  const settle = async () => {
    // whenStable does not see what a test started outside of the zone
    await new Promise(resolve => setTimeout(resolve, 5));
    await harness.fixture.whenStable();
    harness.detectChanges();
  };
  const open = async (url: string) => {
    harness = await RouterTestingHarness.create();
    component = await harness.navigateByUrl(url, RequestsComponent);
    await settle();
  };
  const go = async (url: string) => {
    await harness.navigateByUrl(url);
    await settle();
  };
  const page = (): HTMLElement => harness.routeNativeElement!;
  const text = (selector: string) => page().querySelector(selector)?.textContent?.replace(/\s+/g, " ").trim();
  const shown = () => component.filteredRequests?.map(e => e.id);
  const url = () => TestBed.inject(Router).parseUrl(TestBed.inject(Router).url);
  const path = () => url().root.children["primary"].segments.map(segment => segment.path);
  const button = (label: string) =>
    Array.from(page().querySelectorAll("button")).find(b => b.textContent?.trim() === label)!;

  describe("route", () => {
    it("shows matched and unmatched requests in the order of the journal", async () => {
      await open("/requests");

      expect(shown()).toEqual(["1", "2", "3", "4", "5"]);
      const rows = Array.from(page().querySelectorAll("wm-list-view li[id]"));
      expect(rows[0].textContent).toContain("200");
      expect(rows[0].textContent).not.toContain("No match");
      expect(rows[3].textContent).toContain("No match");
    });

    it("redirects /matched and keeps the selection and the filter", async () => {
      await open("/matched?active=2&method=POST");

      expect(path()).toEqual(["requests"]);
      expect(url().queryParams).toEqual({ active: "2", method: "POST", show: "matched" });
      expect(shown()).toEqual(["2", "3"]);
    });

    it("redirects /unmatched and keeps the selection and the filter", async () => {
      await open("/unmatched?active=5&url=users");

      expect(path()).toEqual(["requests"]);
      expect(url().queryParams).toEqual({ active: "5", url: "users", show: "unmatched" });
      expect(shown()).toEqual(["4", "5"]);
    });

    it("keeps what is shown in the URL", async () => {
      await open("/requests");

      button("No match").click();
      await settle();
      expect(url().queryParams["show"]).toBe("unmatched");
      expect(shown()).toEqual(["4", "5"]);
      expect(getRequests.calls.mostRecent().args[2]).toBeTrue();

      page().querySelector<HTMLButtonElement>("wm-seg button")!.click();
      await settle();
      expect("show" in url().queryParams).toBeFalse();
      expect(shown()?.length).toBe(5);
    });

    it("ignores the status in No match, where every request got the same answer", async () => {
      await open("/requests?status=2xx");
      expect(shown()).toEqual(["1", "2"]);

      button("No match").click();
      await settle();

      expect("status" in url().queryParams).toBeFalse();
      expect(shown()).toEqual(["4", "5"]);
      expect(page().querySelector("wm-journal-filter")).not.toBeNull();
      expect(page().querySelector(".wmJournalFilterStatus")).toBeNull();
    });

    it("ignores the status of a link to No match", async () => {
      await open("/unmatched?status=2xx");

      expect(shown()).toEqual(["4", "5"]);
    });
  });

  describe("filter", () => {
    it("shows only the loaded requests that pass the filter of the route", async () => {
      await open("/requests?method=POST&status=2xx&url=orders");

      expect(component.filter.methods).toEqual(["POST"]);
      expect(shown()).toEqual(["2"]);
      expect(text("#wmRequestsCount")).toBe("1 of 5 · 9 in total");
    });

    it("filters by regex", async () => {
      await open("/requests?method=GET&url=%5E%2Forders%2F%5Cd%2B%24&urlRegex=true");

      expect(shown()).toEqual(["1"]);
    });

    it("is open and counted if the link has one", async () => {
      await open("/requests?method=POST&url=o&urlRegex=true");
      expect(page().querySelector("wm-journal-filter")).not.toBeNull();
      expect(text("#wmFilterToggle")).toBe("Filter 2");

      page().querySelector<HTMLButtonElement>("#wmFilterToggle")!.click();
      harness.detectChanges();
      expect(page().querySelector("wm-journal-filter")).toBeNull();
    });

    it("asks the server for since and reloads only when since changes", async () => {
      await open("/requests");
      expect(getRequests).toHaveBeenCalledOnceWith(WiremockService.DEFAULT_REQUEST_LIMIT, undefined, false);

      await go("/requests?method=GET");
      expect(getRequests).toHaveBeenCalledTimes(1);
      expect(shown()).toEqual(["1", "4"]);

      const before = Date.now();
      await go("/requests?method=GET&since=5m");
      expect(getRequests).toHaveBeenCalledTimes(2);
      const since = getRequests.calls.mostRecent().args[1]!.getTime();
      expect(since).toBeGreaterThanOrEqual(before - 5 * 60_000 - 1000);
      expect(since).toBeLessThanOrEqual(Date.now() - 5 * 60_000);
    });

    it("puts a changed filter into the route, so the view can be shared", async () => {
      await open("/requests?show=matched&active=1&url=x");

      component.changeFilter(new JournalFilter({ methods: ["GET"], status: "2xx" }));
      await settle();

      expect(url().queryParams).toEqual({ show: "matched", active: "1", method: "GET", status: "2xx" });
    });
  });

  describe("limit", () => {
    it("loads only the newest requests by default", async () => {
      await open("/requests");

      expect(getRequests).toHaveBeenCalledOnceWith(200, undefined, false);
    });

    it("reloads with a larger limit or without one and keeps the filter", async () => {
      await open("/requests?since=15m&show=unmatched");

      component.changeLimit(1000);
      expect(getRequests.calls.mostRecent().args).toEqual([1000, jasmine.any(Date) as any, true]);

      component.changeLimit(undefined);
      expect(getRequests.calls.mostRecent().args).toEqual([undefined, jasmine.any(Date) as any, true]);
      expect(component.limits.map(limit => limit.label)).toEqual(["Last 200", "Last 1000", "Last 5000", "All"]);
    });
  });

  describe("journal", () => {
    it("reloads after a reset, which is a write action", async () => {
      await open("/requests");
      const reset = spyOn(TestBed.inject(WiremockService), "resetJournal").and.returnValue(of(undefined as any));
      getRequests.and.returnValue(of(answer([])));

      const resetButton = page().querySelector<HTMLButtonElement>("#wmResetJournal")!;
      expect(resetButton.hasAttribute("wmWriteAction")).toBeTrue();
      resetButton.click();
      await settle();

      expect(reset).toHaveBeenCalledTimes(1);
      expect(shown()).toEqual([]);
      expect(text("wm-empty")).toBe("No requests");
    });

    it("says so when nothing passes the filter", async () => {
      await open("/requests?url=nothing");

      expect(text("wm-empty")).toBe("No results");
    });

    it("says so when the journal is off and stops asking", fakeAsync(() => {
      const error = { status: "500", message: "...RequestJournalDisabledException: The request journal is disabled" };
      getRequests.and.returnValue(failing({ status: 500, error }));
      open("/requests");
      flush();
      harness.detectChanges();

      expect(text("wm-empty")).toBe("Request journal is off");
      expect(text(".wmRequestsState")).toBe("");

      matched.next({});
      tick(5000);
      expect(getRequests).toHaveBeenCalledTimes(1);
      flush();
    }));

    it("keeps the list when a reload fails and offers a retry", async () => {
      await open("/requests");
      getRequests.and.returnValue(failing({ status: 0 }));

      component.load();
      await settle();
      expect(text(".wmRequestsState")).toContain("Could not load");
      expect(shown()?.length).toBe(5);

      getRequests.and.returnValue(of(answer(JOURNAL.slice(0, 1))));
      button("Retry").click();
      await settle();
      expect(text(".wmRequestsState")).toBe("1 of 1");
    });
  });

  describe("live updates", () => {
    beforeEach(fakeAsync(() => {
      open("/requests");
      flush();
      getRequests.calls.reset();
    }));

    it("reloads for matched and for unmatched requests", fakeAsync(() => {
      matched.next({});
      tick(1500);
      expect(getRequests).toHaveBeenCalledTimes(1);

      unmatched.next({});
      tick(1500);
      expect(getRequests).toHaveBeenCalledTimes(2);
      flush();
    }));

    it("loads about once per second under load", fakeAsync(() => {
      for (let i = 0; i < 500; i++) {
        matched.next({});
        tick(10);
      }
      tick(2000);

      expect(getRequests.calls.count()).toBeGreaterThanOrEqual(4);
      expect(getRequests.calls.count()).toBeLessThanOrEqual(7);
      flush();
    }));

    it("waits for a slow answer and then loads once more", fakeAsync(() => {
      const slow = new Subject<any>();
      getRequests.and.returnValue(slow);
      for (let i = 0; i < 3; i++) {
        matched.next({});
        tick(1500);
      }
      expect(getRequests).toHaveBeenCalledTimes(1);

      getRequests.and.returnValue(of(answer(JOURNAL)));
      slow.next(answer(JOURNAL));
      tick(2500);
      expect(getRequests).toHaveBeenCalledTimes(2);
      flush();
    }));

    it("rests while auto refresh is paused and catches up afterwards", fakeAsync(() => {
      const autoRefresh = TestBed.inject(AutoRefreshService);
      autoRefresh.setAutoRefresh(false);
      matched.next({});
      tick(3000);
      expect(getRequests).not.toHaveBeenCalled();

      autoRefresh.setAutoRefresh(true);
      tick(3000);
      expect(getRequests).toHaveBeenCalledTimes(1);
      flush();
    }));
  });

  describe("selection", () => {
    it("reuses unchanged events, so the page does not render them again", async () => {
      await open("/requests?active=2");
      const before = component.filteredRequests![1];

      component.load();
      await settle();

      expect(component.filteredRequests![1]).toBe(before);
    });

    it("stays when newer requests push it out of the limit", async () => {
      await open("/requests?active=2");
      component.limit = 2;
      getRequests.and.returnValue(of(answer([event("7", "GET", "/", 200), event("6", "GET", "/", 200)], 7)));

      component.load();
      await settle();

      expect(shown()).toEqual(["7", "6", "2"]);
      expect(getRequest).not.toHaveBeenCalled();
      expect(url().queryParams["active"]).toBe("2");
    });

    it("is fetched when a link points beyond the limit", async () => {
      getRequests.and.returnValue(of(answer(Array.from({ length: 200 }, (_, i) => event("n" + i, "GET", "/", 200)))));
      getRequest.and.returnValue(of(event("old", "GET", "/old", 200)));

      await open("/requests?active=old");

      expect(getRequest).toHaveBeenCalledOnceWith("old");
      expect(shown()?.at(-1)).toBe("old");
      expect(url().queryParams["active"]).toBe("old");
    });

    it("is gone after a reset", async () => {
      await open("/requests?active=2");
      getRequests.and.returnValue(of(answer([])));

      component.load();
      await settle();

      expect(shown()).toEqual([]);
    });
  });
});
