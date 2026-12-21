import { NEVER, of } from "rxjs";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { ActivatedRoute, Router } from "@angular/router";

import { MatchedComponent } from "./matched.component";
import { WiremockService } from "../../services/wiremock.service";
import { WebSocketService } from "../../services/web-socket.service";
import { MessageService } from "../message/message.service";
import { AutoRefreshService } from "../../services/auto-refresh.service";
import { RequestStubService } from "../../services/request-stub.service";
import { ServeEvent } from "../../model/wiremock/serve-event";

describe("MatchedComponent stub from request", () => {
  it("creates a stub from the served request, with the JSON body only when asked to", () => {
    const requestStubService = jasmine.createSpyObj<RequestStubService>("RequestStubService", ["createAndOpen"]);
    const component = new MatchedComponent(
      jasmine.createSpyObj<WiremockService>("WiremockService", ["getRequests"]),
      { observe: () => NEVER } as unknown as WebSocketService,
      jasmine.createSpyObj<MessageService>("MessageService", ["setMessage"]),
      {} as AutoRefreshService,
      {} as NgbModal,
      requestStubService,
      { queryParams: of({}) } as unknown as ActivatedRoute,
      jasmine.createSpyObj<Router>("Router", ["navigate"])
    );
    const event = new ServeEvent().deserialize({
      id: "e1",
      request: { method: "GET", url: "/a", loggedDate: 0 },
      response: { status: 200 },
      responseDefinition: {},
      wasMatched: true,
    } as any);

    component.createStub(event);
    expect(requestStubService.createAndOpen).toHaveBeenCalledWith(event.request, { includeJsonBody: false });

    component.includeJsonBody = true;
    component.createStub(event);
    expect(requestStubService.createAndOpen).toHaveBeenCalledWith(event.request, { includeJsonBody: true });
  });
});
