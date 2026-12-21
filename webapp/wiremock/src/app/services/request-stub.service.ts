import { Injectable } from "@angular/core";
import { Router } from "@angular/router";
import { WiremockService } from "./wiremock.service";
import { Message, MessageService, MessageType } from "../components/message/message.service";
import { LoggedRequest } from "../model/wiremock/logged-request";
import { RequestStubBuilder, RequestStubOptions } from "./request-stub-builder";
import { UtilService } from "./util.service";

/** Creates a stub mapping from a journal request and opens it in the mappings view. */
@Injectable({
  providedIn: "root",
})
export class RequestStubService {
  constructor(
    private wiremockService: WiremockService,
    private messageService: MessageService,
    private router: Router
  ) {}

  createAndOpen(request: LoggedRequest, options: RequestStubOptions = {}) {
    const stub = RequestStubBuilder.stubFor(request, options);
    this.wiremockService.saveNewMapping(RequestStubBuilder.toJson(stub)).subscribe({
      next: created => {
        this.messageService.setMessage(new Message("Stub created", MessageType.INFO));
        this.router.navigate(["/mappings"], { queryParams: { active: created.uuid } });
      },
      error: err => UtilService.showErrorMessage(this.messageService, err),
    });
  }
}
