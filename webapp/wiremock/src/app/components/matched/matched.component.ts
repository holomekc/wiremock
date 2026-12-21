import { Component, HostBinding, OnDestroy, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { WiremockService } from "../../services/wiremock.service";
import { WebSocketService } from "../../services/web-socket.service";
import { Message, MessageService, MessageType } from "../message/message.service";
import { UtilService } from "../../services/util.service";
import { GetServeEventsResult } from "../../model/wiremock/get-serve-events-result";
import { ServeEvent } from "../../model/wiremock/serve-event";
import { debounceTime, filter, takeUntil } from "rxjs/operators";
import { Subject } from "rxjs/internal/Subject";
import { CurlExtractor } from "../../services/curl-extractor";
import { AutoRefreshService } from "../../services/auto-refresh.service";
import { CurlPreviewComponent } from "../curl-preview/curl-preview.component";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { RequestStubService } from "../../services/request-stub.service";
import { ActivatedRoute, Params, Router } from "@angular/router";
import { JournalFilter } from "../../model/journal-filter";

@Component({
  selector: "wm-matched",
  templateUrl: "./matched.component.html",
  styleUrls: ["./matched.component.scss"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class MatchedComponent implements OnInit, OnDestroy {
  @HostBinding("class") classes = "wmHolyGrailBody";

  private ngUnsubscribe: Subject<boolean> = new Subject();

  /** Create Stub also matches a JSON body with equalToJson. */
  includeJsonBody = false;

  /** Newest requests to load, undefined loads all. */
  limit: number | undefined = WiremockService.DEFAULT_REQUEST_LIMIT;
  limits = WiremockService.REQUEST_LIMITS;

  serveEventResult?: GetServeEventsResult;

  /** The structured filter, kept in the route's query params. */
  filter = new JournalFilter();
  /** Loaded requests that pass the filter. */
  filteredRequests: ServeEvent[] = [];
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
      .observe("matched")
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
    this.filteredRequests = (this.serveEventResult?.requests ?? []).filter(request =>
      matches({
        method: request.request.method,
        url: request.request.url,
        status: request.response?.status,
        loggedDate: request.request.loggedDate,
      })
    );
  }

  changeLimit(limit: number | undefined) {
    this.limit = limit;
    this.loadMappings();
  }

  private loadMappings() {
    this.loadedSince = this.filter.since;
    this.wiremockService.getRequests(this.limit, this.filter.sinceDate(new Date())).subscribe(
      data => {
        this.serveEventResult = new GetServeEventsResult().deserialize(data, true);
        this.applyFilter();
      },
      err => {
        UtilService.showErrorMessage(this.messageService, err);
      }
    );
  }

  copyCurl(request: ServeEvent) {
    if (UtilService.copyToClipboard(CurlExtractor.copyCurl(request))) {
      this.messageService.setMessage(new Message("Curl copied to clipboard", MessageType.INFO));
    } else {
      this.messageService.setMessage(new Message("Was not able to copy. Details in log", MessageType.ERROR));
    }
  }

  editCurl(request: ServeEvent) {
    const curl = CurlExtractor.extractCurl(request);
    const modalRef = this.modalService.open(CurlPreviewComponent, {
      size: "lg",
      windowClass: "modal-h70",
    });
    modalRef.componentInstance.curl = curl;
  }

  createStub(event: ServeEvent) {
    this.requestStubService.createAndOpen(event.request, { includeJsonBody: this.includeJsonBody });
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
