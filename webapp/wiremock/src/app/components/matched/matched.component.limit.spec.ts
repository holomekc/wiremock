import { NEVER, of } from "rxjs";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { ActivatedRoute, Router } from "@angular/router";

import { MatchedComponent } from "./matched.component";
import { WiremockService } from "../../services/wiremock.service";
import { WebSocketService } from "../../services/web-socket.service";
import { MessageService } from "../message/message.service";
import { AutoRefreshService } from "../../services/auto-refresh.service";
import { RequestStubService } from "../../services/request-stub.service";

describe("MatchedComponent request limit", () => {
  let component: MatchedComponent;
  let wiremockService: jasmine.SpyObj<WiremockService>;

  beforeEach(() => {
    wiremockService = jasmine.createSpyObj<WiremockService>("WiremockService", ["getRequests"]);
    wiremockService.getRequests.and.returnValue(of({ requests: [], meta: { total: 0 } } as any));
    component = new MatchedComponent(
      wiremockService,
      { observe: () => NEVER } as unknown as WebSocketService,
      jasmine.createSpyObj<MessageService>("MessageService", ["setMessage"]),
      {} as AutoRefreshService,
      {} as NgbModal,
      {} as RequestStubService,
      { queryParams: of({}) } as unknown as ActivatedRoute,
      jasmine.createSpyObj<Router>("Router", ["navigate"])
    );
  });

  it("loads only the newest requests by default", () => {
    component.ngOnInit();

    expect(wiremockService.getRequests).toHaveBeenCalledOnceWith(WiremockService.DEFAULT_REQUEST_LIMIT, undefined);
    expect(WiremockService.DEFAULT_REQUEST_LIMIT).toBe(200);
  });

  it("reloads with a larger limit or without one", () => {
    component.ngOnInit();

    component.changeLimit(1000);
    expect(wiremockService.getRequests).toHaveBeenCalledWith(1000, undefined);

    component.changeLimit(undefined);
    expect(wiremockService.getRequests).toHaveBeenCalledWith(undefined, undefined);
    expect(component.limit).toBeUndefined();
  });
});
