import { Component, HostBinding, OnDestroy, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { UtilService } from "../../services/util.service";
import { WiremockService } from "../../services/wiremock.service";
import { WebSocketService } from "../../services/web-socket.service";
import { Message, MessageService, MessageType } from "../message/message.service";
import { FindRequestResult } from "../../model/wiremock/find-request-result";
import { LoggedRequest } from "../../model/wiremock/logged-request";
import { debounceTime, filter, takeUntil } from "rxjs/operators";
import { Subject } from "rxjs/internal/Subject";
import { CurlExtractor } from "../../services/curl-extractor";
import { AutoRefreshService } from "../../services/auto-refresh.service";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { RequestStubService } from "../../services/request-stub.service";
import { ActivatedRoute, Params, Router } from "@angular/router";
import { JournalFilter } from "../../model/journal-filter";
import { CurlPreviewComponent } from "../curl-preview/curl-preview.component";
import { RequestStubBuilder } from "../../services/request-stub-builder";

@Component({
  selector: "wm-unmatched",
  templateUrl: "./unmatched.component.html",
  styleUrls: ["./unmatched.component.scss"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class UnmatchedComponent implements OnInit, OnDestroy {
  @HostBinding("class") classes = "wmHolyGrailBody";

  private ngUnsubscribe: Subject<boolean> = new Subject();

  /** Create Stub also matches a JSON body with equalToJson. */
  includeJsonBody = false;

  /** Newest requests to load, undefined loads all. */
  limit: number | undefined = WiremockService.DEFAULT_REQUEST_LIMIT;
  limits = WiremockService.REQUEST_LIMITS;

  requestResult!: FindRequestResult;

  /** The structured filter, kept in the route's query params. */
  filter = new JournalFilter();
  /** Loaded requests that pass the filter. */
  filteredRequests: LoggedRequest[] = [];
  /** since of the last load, null before the first one. */
  private loadedSince: string | undefined | null = null;

  constructor(
    private wiremockService: WiremockService,
    private webSocketService: WebSocketService,
    private messageService: MessageService,
    private autoRefreshService: AutoRefreshService,
    private modalService: NgbModal,
    private requestStubService: RequestStubService,
    private route: ActivatedRoute,
    private router: Router
  ) {}

  ngOnInit() {
    this.webSocketService
      .observe("unmatched")
      .pipe(
        filter(() => this.autoRefreshService.isAutoRefreshEnabled()),
        takeUntil(this.ngUnsubscribe),
        debounceTime(100)
      )
      .subscribe(() => {
        this.loadMappings();
      });

    this.route.queryParams.pipe(takeUntil(this.ngUnsubscribe)).subscribe(params => this.readFilter(params));
  }

  onFilterChange(filter: JournalFilter) {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: filter.toParams(),
      queryParamsHandling: "merge",
      replaceUrl: true,
    });
  }

  /** since filters on the server and needs a reload, the other filters only the loaded requests. */
  private readFilter(params: Params) {
    const filter = JournalFilter.fromParams(params);
    const changed = JSON.stringify(filter.toParams()) !== JSON.stringify(this.filter.toParams());
    this.filter = filter;
    if (this.loadedSince === null || filter.since !== this.loadedSince) {
      this.loadMappings();
    } else if (changed) {
      this.applyFilter();
    }
  }

  private applyFilter() {
    const matches = this.filter.predicate(this.filter.sinceDate(new Date()));
    this.filteredRequests = (this.requestResult?.requests ?? []).filter(request =>
      matches({ method: request.method, url: request.url, loggedDate: request.loggedDate })
    );
  }

  changeLimit(limit: number | undefined) {
    this.limit = limit;
    this.loadMappings();
  }

  private loadMappings() {
    this.loadedSince = this.filter.since;
    this.wiremockService.getUnmatched(this.limit, this.filter.sinceDate(new Date())).subscribe(
      data => {
        this.requestResult = new FindRequestResult().deserialize(data);
        this.applyFilter();
      },
      err => {
        UtilService.showErrorMessage(this.messageService, err);
      }
    );
  }

  isSoapRequest(request: LoggedRequest): boolean {
    if (UtilService.isUndefined(request) || UtilService.isUndefined(request.body)) {
      return false;
    }
    return UtilService.isDefined(request.body.match(UtilService.getSoapRecognizeRegex()));
  }

  copyRequest(request: LoggedRequest) {
    this.copyMappingTemplateToClipboard(RequestStubBuilder.toJson(RequestStubBuilder.stubFor(request)));
  }

  copySoap(request: LoggedRequest) {
    const stub = RequestStubBuilder.soapStubFor(request);
    this.copyMappingTemplateToClipboard(stub && RequestStubBuilder.toJson(stub));
  }

  copyCurl(request: LoggedRequest) {
    if (UtilService.copyToClipboard(CurlExtractor.copyCurl(request))) {
      this.messageService.setMessage(new Message("Curl copied to clipboard", MessageType.INFO));
    } else {
      this.messageService.setMessage(new Message("Was not able to copy. Details in log", MessageType.ERROR));
    }
  }

  editCurl(request: LoggedRequest) {
    const curl = CurlExtractor.extractCurl(request);
    const modalRef = this.modalService.open(CurlPreviewComponent, {
      size: "lg",
      windowClass: "modal-h70",
    });
    modalRef.componentInstance.curl = curl;
  }

  private copyMappingTemplateToClipboard(message?: string) {
    if (message && UtilService.copyToClipboard(message)) {
      this.messageService.setMessage(new Message("Mapping template copied to clipboard", MessageType.INFO));
    } else {
      this.messageService.setMessage(new Message("Was not able to copy. Details in log", MessageType.ERROR));
    }
  }

  createStub(request: LoggedRequest) {
    this.requestStubService.createAndOpen(request, { includeJsonBody: this.includeJsonBody });
  }

  resetJournal() {
    this.wiremockService.resetJournal().subscribe(
      () => {
        // do nothing
      },
      err => {
        UtilService.showErrorMessage(this.messageService, err);
      }
    );
  }

  ngOnDestroy(): void {
    this.ngUnsubscribe.next(true);
    this.ngUnsubscribe.complete();
  }
}
