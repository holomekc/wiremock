import { NEVER, of } from "rxjs";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";

import { UnmatchedComponent } from "./unmatched.component";
import { WiremockService } from "../../services/wiremock.service";
import { WebSocketService } from "../../services/web-socket.service";
import { MessageService } from "../message/message.service";
import { AutoRefreshService } from "../../services/auto-refresh.service";
import { RequestStubService } from "../../services/request-stub.service";

describe("UnmatchedComponent request limit", () => {
  let component: UnmatchedComponent;
  let wiremockService: jasmine.SpyObj<WiremockService>;

  beforeEach(() => {
    wiremockService = jasmine.createSpyObj<WiremockService>("WiremockService", ["getUnmatched"]);
    wiremockService.getUnmatched.and.returnValue(of({ requests: [], requestJournalDisabled: false } as any));
    component = new UnmatchedComponent(
      wiremockService,
      { observe: () => NEVER } as unknown as WebSocketService,
      jasmine.createSpyObj<MessageService>("MessageService", ["setMessage"]),
      {} as AutoRefreshService,
      {} as NgbModal,
      {} as RequestStubService
    );
  });

  it("loads only the newest unmatched requests by default", () => {
    component.ngOnInit();

    expect(wiremockService.getUnmatched).toHaveBeenCalledOnceWith(WiremockService.DEFAULT_REQUEST_LIMIT);
  });

  it("reloads with a larger limit or without one", () => {
    component.ngOnInit();

    component.changeLimit(5000);
    expect(wiremockService.getUnmatched).toHaveBeenCalledWith(5000);

    component.changeLimit(undefined);
    expect(wiremockService.getUnmatched).toHaveBeenCalledWith(undefined);
  });
});
