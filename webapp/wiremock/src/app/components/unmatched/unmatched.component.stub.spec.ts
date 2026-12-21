import { NEVER, of } from "rxjs";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { ActivatedRoute, Router } from "@angular/router";

import { UnmatchedComponent } from "./unmatched.component";
import { WiremockService } from "../../services/wiremock.service";
import { WebSocketService } from "../../services/web-socket.service";
import { MessageService } from "../message/message.service";
import { AutoRefreshService } from "../../services/auto-refresh.service";
import { UtilService } from "../../services/util.service";
import { LoggedRequest } from "../../model/wiremock/logged-request";
import { RequestStubService } from "../../services/request-stub.service";

describe("UnmatchedComponent stub templates", () => {
  let component: UnmatchedComponent;
  let copied: string[];
  let requestStubService: jasmine.SpyObj<RequestStubService>;

  const request = (overrides: Partial<LoggedRequest>): LoggedRequest => {
    return new LoggedRequest().deserialize({ method: "GET", url: "/", loggedDate: 0, ...overrides } as LoggedRequest);
  };

  beforeEach(() => {
    copied = [];
    spyOn(UtilService, "copyToClipboard").and.callFake((text: string) => {
      copied.push(text);
      return true;
    });
    requestStubService = jasmine.createSpyObj<RequestStubService>("RequestStubService", ["createAndOpen"]);
    component = new UnmatchedComponent(
      jasmine.createSpyObj<WiremockService>("WiremockService", ["getUnmatched"]),
      { observe: () => NEVER } as unknown as WebSocketService,
      jasmine.createSpyObj<MessageService>("MessageService", ["setMessage"]),
      {} as AutoRefreshService,
      {} as NgbModal,
      requestStubService,
      { queryParams: of({}) } as unknown as ActivatedRoute,
      jasmine.createSpyObj<Router>("Router", ["navigate"])
    );
  });

  it("copies a mapping template that stays valid JSON for urls with quotes", () => {
    component.copyRequest(request({ url: '/say"hi"?q=a\\b' }));

    const stub = JSON.parse(copied[0]);
    expect(stub.request.urlPath).toBe('/say"hi"');
    expect(stub.request.queryParameters.q.equalTo).toBe("a\\b");
  });

  it("copies a SOAP template that stays valid JSON", () => {
    const body =
      '<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" xmlns:x="urn:a&quot;b">' +
      "<s:Body><x:op/></s:Body></s:Envelope>";

    component.copySoap(request({ method: "POST", url: "/ws", body }));

    const stub = JSON.parse(copied[0]);
    expect(stub.request.bodyPatterns[0].matchesXPath).toBe("/s:Envelope/s:Body/x:op");
  });

  it("creates a stub from the request, with the JSON body only when asked to", () => {
    const loggedRequest = request({ method: "POST", body: "{}" });

    component.createStub(loggedRequest);
    expect(requestStubService.createAndOpen).toHaveBeenCalledWith(loggedRequest, { includeJsonBody: false });

    component.includeJsonBody = true;
    component.createStub(loggedRequest);
    expect(requestStubService.createAndOpen).toHaveBeenCalledWith(loggedRequest, { includeJsonBody: true });
  });
});
