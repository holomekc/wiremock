import { ChangeDetectionStrategy, Component, HostBinding, inject, OnDestroy, OnInit } from "@angular/core";
import { HttpErrorResponse } from "@angular/common/http";
import { ActivatedRoute, Params, Router } from "@angular/router";
import { merge, Observable, of, Subject, Subscription } from "rxjs";
import { catchError, delay, filter, map, skip, switchMap, takeUntil, throttleTime } from "rxjs/operators";
import { JournalFilter } from "../../model/journal-filter";
import { GetServeEventsResult } from "../../model/wiremock/get-serve-events-result";
import { ServeEvent } from "../../model/wiremock/serve-event";
import { AutoRefreshService } from "../../services/auto-refresh.service";
import { UtilService } from "../../services/util.service";
import { WebSocketService } from "../../services/web-socket.service";
import { WiremockService } from "../../services/wiremock.service";
import { SegOption } from "../../ui/seg.component";
import { MessageService } from "../message/message.service";

export type RequestsShow = "all" | "matched" | "unmatched";

/** Under load every request sends an event. */
const REFRESH_INTERVAL = 1000;
/** The server sends the event shortly before the request is in the journal. */
const JOURNAL_DELAY = 100;

/** The request journal: matched and unmatched requests, newest first. */
@Component({
  selector: "wm-requests",
  templateUrl: "./requests.component.html",
  styleUrls: ["./requests.component.scss"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class RequestsComponent implements OnInit, OnDestroy {
  @HostBinding("class") classes = "wmHolyGrailBody";

  private readonly wiremockService = inject(WiremockService);
  private readonly webSocketService = inject(WebSocketService);
  private readonly messageService = inject(MessageService);
  private readonly autoRefreshService = inject(AutoRefreshService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  private readonly ngUnsubscribe = new Subject<void>();

  readonly showOptions: SegOption<RequestsShow>[] = [
    { value: "all", label: "All" },
    { value: "matched", label: "Matched" },
    { value: "unmatched", label: "No match" },
  ];
  /** Kept in the route's query params, like the filter. */
  show: RequestsShow = "all";
  filter = new JournalFilter();
  filterOpen = false;

  /** Newest requests to load, undefined loads all. */
  limit: number | undefined = WiremockService.DEFAULT_REQUEST_LIMIT;
  readonly limits = [
    ...WiremockService.REQUEST_LIMITS.map(limit => ({ value: limit, label: `Last ${limit}` })),
    { value: undefined, label: "All" },
  ];

  result?: GetServeEventsResult;
  /** Loaded requests that pass the filter. Undefined before the first load. */
  filteredRequests?: ServeEvent[];
  journalDisabled = false;
  failed = false;

  private activeId?: string;
  private loadedSince?: string;
  private loading?: Subscription;
  /** Something changed while loading. */
  private outdated = false;
  private readonly outdated$ = new Subject<void>();

  ngOnInit() {
    merge(
      this.webSocketService.observe("matched"),
      this.webSocketService.observe("unmatched"),
      this.autoRefreshService.autoRefresh$.pipe(skip(1)),
      this.outdated$
    )
      .pipe(
        throttleTime(REFRESH_INTERVAL, undefined, { leading: true, trailing: true }),
        delay(JOURNAL_DELAY),
        filter(() => this.autoRefreshService.isAutoRefreshEnabled() && !this.journalDisabled),
        takeUntil(this.ngUnsubscribe)
      )
      .subscribe(() => this.refresh());

    let first = true;
    this.route.queryParams.pipe(takeUntil(this.ngUnsubscribe)).subscribe(params => {
      this.readParams(params, first);
      first = false;
    });
  }

  /** since and unmatched filter on the server and need a reload, the rest filters only the loaded requests. */
  private readParams(params: Params, first: boolean) {
    const before = this.show;
    const filterBefore = JSON.stringify(this.filter.toParams());
    this.activeId = params["active"];
    this.show = params["show"] === "matched" || params["show"] === "unmatched" ? params["show"] : "all";
    this.filter = JournalFilter.fromParams(params);
    if (this.show === "unmatched") {
      // all of them got the same answer
      this.filter.status = undefined;
    }
    if (first) {
      this.filterOpen = this.filter.isActive();
      this.load();
      return;
    }
    if (this.show !== before || JSON.stringify(this.filter.toParams()) !== filterBefore) {
      this.applyFilter();
    }
    if (this.filter.since !== this.loadedSince || (this.show === "unmatched") !== (before === "unmatched")) {
      this.load();
    }
  }

  changeShow(show: RequestsShow) {
    this.setParams({ show: show === "all" ? null : show, ...(show === "unmatched" ? { status: null } : {}) });
  }

  changeFilter(filter: JournalFilter) {
    this.setParams(filter.toParams());
  }

  private setParams(queryParams: Params) {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      queryParamsHandling: "merge",
      replaceUrl: true,
    });
  }

  changeLimit(limit: number | undefined) {
    this.limit = limit;
    this.load();
  }

  private applyFilter() {
    if (!this.result) {
      return;
    }
    const matches = this.filter.predicate(this.filter.sinceDate(new Date()));
    this.filteredRequests = this.result.requests.filter(
      event =>
        (this.show === "all" || event.isUnmatched() === (this.show === "unmatched")) &&
        matches({
          method: event.request.method,
          url: event.request.url,
          status: event.response?.status,
          loggedDate: event.request.loggedDate,
        })
    );
  }

  filterCount(): number {
    return Object.entries(this.filter.toParams()).filter(([key, value]) => value !== null && key !== "urlRegex").length;
  }

  emptyText(): string {
    if (this.journalDisabled) {
      return "Request journal is off";
    }
    if (this.failed) {
      return "";
    }
    return this.result?.requests.length || this.filter.since ? "No results" : "No requests";
  }

  /** Never more than one request at a time. */
  private refresh() {
    if (this.loading) {
      this.outdated = true;
    } else {
      this.load();
    }
  }

  load() {
    this.loading?.unsubscribe();
    this.outdated = false;
    this.loadedSince = this.filter.since;
    const limit = this.limit;
    const loading = new Subscription();
    this.loading = loading;
    loading.add(
      this.wiremockService
        .getRequests(limit, this.filter.sinceDate(new Date()), this.show === "unmatched")
        .pipe(switchMap(data => this.withActive(data, limit)))
        .subscribe({
          next: result => {
            this.result = result;
            this.failed = false;
            this.journalDisabled = result.requestJournalDisabled;
            this.applyFilter();
            this.loaded();
          },
          error: (err: HttpErrorResponse) => {
            // the server answers 500 with the name of the exception
            this.journalDisabled = /RequestJournalDisabled/.test(JSON.stringify(err.error));
            this.failed = !this.journalDisabled;
            this.filteredRequests ??= [];
            this.loaded();
          },
        })
    );
  }

  private loaded() {
    this.loading = undefined;
    if (this.outdated) {
      this.outdated$.next();
    }
  }

  /** Keeps the selected request, also when newer ones pushed it out of the limit. */
  private withActive(data: GetServeEventsResult, limit?: number): Observable<GetServeEventsResult> {
    const known = new Map(this.result?.requests.map(event => [event.id, event]));
    const result = new GetServeEventsResult().deserialize(data, known);
    const id = this.activeId;
    if (!id || limit === undefined || result.requests.length < limit || result.requests.some(e => e.id === id)) {
      return of(result);
    }
    const active = known.get(id);
    const active$ = active
      ? of(active)
      : this.wiremockService.getRequest(id).pipe(
          map(event => new ServeEvent().deserialize(event)),
          catchError(() => of(undefined))
        );
    return active$.pipe(
      map(event => {
        if (event) {
          result.requests.push(event);
        }
        return result;
      })
    );
  }

  resetJournal() {
    this.wiremockService.resetJournal().subscribe({
      next: () => this.load(),
      error: err => UtilService.showErrorMessage(this.messageService, err),
    });
  }

  ngOnDestroy(): void {
    this.loading?.unsubscribe();
    this.ngUnsubscribe.next();
    this.ngUnsubscribe.complete();
  }
}
