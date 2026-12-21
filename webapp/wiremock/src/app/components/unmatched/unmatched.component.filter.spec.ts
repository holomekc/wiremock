import { BehaviorSubject, NEVER, of } from "rxjs";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { ActivatedRoute, Params, Router } from "@angular/router";

import { UnmatchedComponent } from "./unmatched.component";
import { WiremockService } from "../../services/wiremock.service";
import { WebSocketService } from "../../services/web-socket.service";
import { MessageService } from "../message/message.service";
import { AutoRefreshService } from "../../services/auto-refresh.service";
import { RequestStubService } from "../../services/request-stub.service";
import { JournalFilter } from "../../model/journal-filter";

describe("UnmatchedComponent journal filter", () => {
  let component: UnmatchedComponent;
  let wiremockService: jasmine.SpyObj<WiremockService>;
  let router: jasmine.SpyObj<Router>;
  let queryParams: BehaviorSubject<Params>;
  let route: ActivatedRoute;

  beforeEach(() => {
    wiremockService = jasmine.createSpyObj<WiremockService>("WiremockService", ["getUnmatched"]);
    wiremockService.getUnmatched.and.returnValue(
      of({
        requests: [
          { id: "1", method: "GET", url: "/orders/1", loggedDate: Date.now() },
          { id: "2", method: "POST", url: "/orders", loggedDate: Date.now() },
          { id: "3", method: "GET", url: "/users", loggedDate: Date.now() },
        ],
        meta: { total: 7 },
        requestJournalDisabled: false,
      } as any)
    );
    router = jasmine.createSpyObj<Router>("Router", ["navigate"]);
    queryParams = new BehaviorSubject<Params>({});
    route = { queryParams } as unknown as ActivatedRoute;
    component = new UnmatchedComponent(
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
    queryParams.next({ method: "GET", url: "^/orders/\\d+$", urlRegex: "true" });

    component.ngOnInit();

    expect(component.filteredRequests.map(r => r.getId())).toEqual(["1"]);
    expect(component.requestResult.meta?.total).toBe(7);
  });

  it("asks the server for since and reloads only when since changes", () => {
    component.ngOnInit();
    expect(wiremockService.getUnmatched).toHaveBeenCalledOnceWith(WiremockService.DEFAULT_REQUEST_LIMIT, undefined);

    queryParams.next({ url: "users" });
    expect(wiremockService.getUnmatched).toHaveBeenCalledTimes(1);
    expect(component.filteredRequests.map(r => r.getId())).toEqual(["3"]);

    queryParams.next({ url: "users", since: "2020-01-01T00:00:00.000Z" });
    expect(wiremockService.getUnmatched).toHaveBeenCalledTimes(2);
    expect(wiremockService.getUnmatched.calls.mostRecent().args[1]).toEqual(new Date("2020-01-01T00:00:00.000Z"));
  });

  it("puts a changed filter into the route, so the view can be shared", () => {
    component.ngOnInit();

    component.onFilterChange(new JournalFilter({ url: "x" }));

    expect(router.navigate).toHaveBeenCalledOnceWith([], {
      relativeTo: route,
      queryParams: { method: null, status: null, since: null, url: "x", urlRegex: null },
      queryParamsHandling: "merge",
      replaceUrl: true,
    });
  });
});
