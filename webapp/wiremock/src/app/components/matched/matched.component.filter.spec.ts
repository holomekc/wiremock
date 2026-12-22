import { BehaviorSubject, NEVER, of } from "rxjs";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { ActivatedRoute, Params, Router } from "@angular/router";

import { MatchedComponent } from "./matched.component";
import { WiremockService } from "../../services/wiremock.service";
import { WebSocketService } from "../../services/web-socket.service";
import { MessageService } from "../message/message.service";
import { AutoRefreshService } from "../../services/auto-refresh.service";
import { RequestStubService } from "../../services/request-stub.service";
import { JournalFilter } from "../../model/journal-filter";

describe("MatchedComponent journal filter", () => {
  let component: MatchedComponent;
  let wiremockService: jasmine.SpyObj<WiremockService>;
  let router: jasmine.SpyObj<Router>;
  let queryParams: BehaviorSubject<Params>;
  let route: ActivatedRoute;

  const event = (id: string, method: string, url: string, status: number) => {
    return {
      id,
      request: { method, url, loggedDate: Date.now() },
      response: { status },
      responseDefinition: {},
      wasMatched: true,
    };
  };

  beforeEach(() => {
    wiremockService = jasmine.createSpyObj<WiremockService>("WiremockService", ["getRequests"]);
    wiremockService.getRequests.and.returnValue(
      of({
        requests: [
          event("1", "GET", "/orders", 200),
          event("2", "POST", "/orders", 201),
          event("3", "POST", "/orders", 500),
          event("4", "POST", "/users", 201),
        ],
        meta: { total: 9 },
      } as any)
    );
    router = jasmine.createSpyObj<Router>("Router", ["navigate"]);
    queryParams = new BehaviorSubject<Params>({});
    route = { queryParams } as unknown as ActivatedRoute;
    component = new MatchedComponent(
      wiremockService,
      { observe: () => NEVER } as unknown as WebSocketService,
      jasmine.createSpyObj<MessageService>("MessageService", ["setMessage"]),
      {} as AutoRefreshService,
      {} as NgbModal,
      {} as RequestStubService,
      route,
      router
    );
  });

  it("shows only the loaded requests that pass the filter of the route", () => {
    queryParams.next({ method: "POST", status: "2xx", url: "orders" });

    component.ngOnInit();

    expect(component.filter.methods).toEqual(["POST"]);
    expect(component.filteredRequests.map(e => e.id)).toEqual(["2"]);
    expect(component.serveEventResult?.meta.total).toBe(9);
  });

  it("asks the server for since and reloads only when since changes", () => {
    component.ngOnInit();
    expect(wiremockService.getRequests).toHaveBeenCalledOnceWith(WiremockService.DEFAULT_REQUEST_LIMIT, undefined);

    queryParams.next({ method: "GET" });
    expect(wiremockService.getRequests).toHaveBeenCalledTimes(1);
    expect(component.filteredRequests.map(e => e.id)).toEqual(["1"]);

    const before = Date.now();
    queryParams.next({ method: "GET", since: "5m" });
    expect(wiremockService.getRequests).toHaveBeenCalledTimes(2);
    const since = wiremockService.getRequests.calls.mostRecent().args[1]!;
    expect(since.getTime()).toBeGreaterThanOrEqual(before - 5 * 60_000 - 1000);
    expect(since.getTime()).toBeLessThanOrEqual(Date.now() - 5 * 60_000);
  });

  it("keeps the filter when the limit changes", () => {
    queryParams.next({ since: "15m" });
    component.ngOnInit();

    component.changeLimit(1000);

    expect(wiremockService.getRequests.calls.mostRecent().args[0]).toBe(1000);
    expect(wiremockService.getRequests.calls.mostRecent().args[1]).toBeInstanceOf(Date);
  });

  it("puts a changed filter into the route, so the view can be shared", () => {
    component.ngOnInit();

    component.onFilterChange(new JournalFilter({ methods: ["GET"], status: "4xx" }));

    expect(router.navigate).toHaveBeenCalledOnceWith([], {
      relativeTo: route,
      queryParams: { method: "GET", status: "4xx", since: null, url: null, urlRegex: null },
      queryParamsHandling: "merge",
      replaceUrl: true,
    });
  });
});
