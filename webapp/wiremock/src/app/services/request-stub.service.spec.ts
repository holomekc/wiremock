import { of, throwError } from "rxjs";
import { Router } from "@angular/router";

import { RequestStubService } from "./request-stub.service";
import { WiremockService } from "./wiremock.service";
import { MessageService, MessageType } from "../components/message/message.service";
import { LoggedRequest } from "../model/wiremock/logged-request";
import { StubMapping } from "../model/wiremock/stub-mapping";

describe("RequestStubService", () => {
  let service: RequestStubService;
  let wiremockService: jasmine.SpyObj<WiremockService>;
  let messageService: jasmine.SpyObj<MessageService>;
  let router: jasmine.SpyObj<Router>;

  const request = new LoggedRequest().deserialize({
    method: "POST",
    url: "/orders?x=1",
    body: '{"a":1}',
    loggedDate: 0,
  } as LoggedRequest);

  beforeEach(() => {
    wiremockService = jasmine.createSpyObj<WiremockService>("WiremockService", ["saveNewMapping"]);
    messageService = jasmine.createSpyObj<MessageService>("MessageService", ["setMessage"]);
    router = jasmine.createSpyObj<Router>("Router", ["navigate"]);
    service = new RequestStubService(wiremockService, messageService, router);
  });

  it("creates the stub built from the request and opens it in the mappings", () => {
    wiremockService.saveNewMapping.and.returnValue(of({ uuid: "stub-1" } as StubMapping));

    service.createAndOpen(request, { includeJsonBody: true });

    const sent = JSON.parse(wiremockService.saveNewMapping.calls.mostRecent().args[0]);
    expect(sent.request).toEqual({
      method: "POST",
      urlPath: "/orders",
      queryParameters: { x: { equalTo: "1" } },
      bodyPatterns: [{ equalToJson: { a: 1 } }],
    });
    expect(router.navigate).toHaveBeenCalledOnceWith(["/mappings"], { queryParams: { active: "stub-1" } });
  });

  it("reports a failure and stays where it is", () => {
    wiremockService.saveNewMapping.and.returnValue(throwError(() => ({ status: 422, error: {} })));

    service.createAndOpen(request);

    expect(router.navigate).not.toHaveBeenCalled();
    expect(messageService.setMessage).toHaveBeenCalled();
    expect(messageService.setMessage.calls.mostRecent().args[0].type).toBe(MessageType.ERROR);
  });
});
