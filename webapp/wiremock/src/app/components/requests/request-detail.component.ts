import { HttpErrorResponse } from "@angular/common/http";
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from "@angular/core";
import { toObservable, toSignal } from "@angular/core/rxjs-interop";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { of } from "rxjs";
import { catchError, map, startWith, switchMap } from "rxjs/operators";
import { LoggedRequest } from "../../model/wiremock/logged-request";
import { ServeEvent } from "../../model/wiremock/serve-event";
import { CurlExtractor } from "../../services/curl-extractor";
import { RequestStubBuilder } from "../../services/request-stub-builder";
import { RequestStubService } from "../../services/request-stub.service";
import { UtilService } from "../../services/util.service";
import { WiremockService } from "../../services/wiremock.service";
import { CurlPreviewComponent } from "../curl-preview/curl-preview.component";
import { Message, MessageService, MessageType } from "../message/message.service";

interface Fact {
  label: string;
  value: string;
}

/** One request of the journal: why it did not match, what came in and what went out. */
@Component({
  selector: "wm-request-detail",
  templateUrl: "./request-detail.component.html",
  styleUrls: ["./request-detail.component.scss"],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false,
})
export class RequestDetailComponent {
  private readonly wiremockService = inject(WiremockService);
  private readonly messageService = inject(MessageService);
  private readonly modalService = inject(NgbModal);
  private readonly requestStubService = inject(RequestStubService);

  readonly event = input<ServeEvent>();

  protected readonly views = ["Overview", "JSON"] as const;
  protected readonly view = signal<string | undefined>("Overview");
  /** Create mapping also matches a JSON body with equalToJson. */
  protected readonly includeJsonBody = signal(false);

  protected readonly requestFacts = computed(() => RequestDetailComponent.factsOf(this.event()?.request));
  protected readonly responseHeaders = computed(() => RequestDetailComponent.entriesOf(this.event()?.response.headers));
  protected readonly isSoap = computed(() => {
    const body = this.event()?.request.body;
    return !!body && UtilService.getSoapRecognizeRegex().test(body);
  });

  private readonly eventId = computed(() => this.event()?.id);

  /** The mapping that served the request was deleted since. */
  protected readonly mappingGone = toSignal(
    toObservable(this.eventId).pipe(
      switchMap(() => {
        const mappingId = this.event()?.stubMapping?.uuid;
        return mappingId ? this.isGone(mappingId) : of(false);
      })
    ),
    { initialValue: false }
  );

  private isGone(mappingId: string) {
    return this.wiremockService.getMapping(mappingId).pipe(
      map(() => false),
      catchError((err: HttpErrorResponse) => of(err.status === 404)),
      startWith(false)
    );
  }

  protected copyCurl(request: LoggedRequest) {
    this.copy(CurlExtractor.copyCurl(request), "Curl copied to clipboard");
  }

  protected editCurl(request: LoggedRequest) {
    const modalRef = this.modalService.open(CurlPreviewComponent, { size: "lg", windowClass: "modal-h70" });
    modalRef.componentInstance.curl = CurlExtractor.extractCurl(request);
  }

  protected copyRequest(request: LoggedRequest) {
    this.copy(RequestStubBuilder.toJson(RequestStubBuilder.stubFor(request)), "Mapping template copied to clipboard");
  }

  protected copySoap(request: LoggedRequest) {
    const stub = RequestStubBuilder.soapStubFor(request);
    this.copy(stub && RequestStubBuilder.toJson(stub), "Mapping template copied to clipboard");
  }

  private copy(text: string | undefined, success: string) {
    const copied = !!text && UtilService.copyToClipboard(text);
    this.messageService.setMessage(
      copied
        ? new Message(success, MessageType.INFO)
        : new Message("Was not able to copy. Details in log", MessageType.ERROR)
    );
  }

  protected createMapping(request: LoggedRequest) {
    this.requestStubService.createAndOpen(request, { includeJsonBody: this.includeJsonBody() });
  }

  protected downloadBodyFile(name: string) {
    this.wiremockService.downloadFile(name).subscribe({
      error: err => UtilService.showErrorMessage(this.messageService, err),
    });
  }

  private static factsOf(request?: LoggedRequest): Fact[] {
    if (!request) {
      return [];
    }
    const { entriesOf } = RequestDetailComponent;
    return [
      ...entriesOf(request.queryValues(), "Query "),
      ...entriesOf(request.headers),
      ...entriesOf(request.cookies, "Cookie "),
      ...entriesOf(RequestDetailComponent.formOf(request), "Form "),
      ...entriesOf({ "Full URL": request.absoluteUrl, Client: request.clientIp, Protocol: request.protocol }),
    ];
  }

  private static formOf(request: LoggedRequest): Record<string, string[]> {
    const headers: Record<string, string | string[]> = request.headers ?? {};
    const type = Object.keys(headers).find(name => name.toLowerCase() === "content-type");
    const form: Record<string, string[]> = {};
    if (type && String(headers[type]).toLowerCase().startsWith("application/x-www-form-urlencoded")) {
      new URLSearchParams(request.body).forEach((value, name) => (form[name] ??= []).push(value));
    }
    return form;
  }

  /** Several values of one name are on own lines. */
  private static entriesOf(values: object | undefined | null, prefix = ""): Fact[] {
    return Object.entries(values ?? {})
      .filter(([, value]) => value !== undefined && value !== null)
      .map(([name, value]) => ({
        label: prefix + name,
        value: (Array.isArray(value) ? value : [value]).join("\n"),
      }));
  }
}
