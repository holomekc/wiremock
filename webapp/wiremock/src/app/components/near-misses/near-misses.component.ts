import { ChangeDetectionStrategy, Component, Input, OnChanges, OnDestroy, SimpleChanges } from "@angular/core";
import { Subject, of } from "rxjs";
import { catchError, map, switchMap, takeUntil } from "rxjs/operators";
import { LoggedRequest } from "../../model/wiremock/logged-request";
import { NearMiss } from "../../model/wiremock/near-miss";
import { DiffSection, NearMissDiff } from "../../services/near-miss-diff";
import { WiremockService } from "../../services/wiremock.service";

export interface NearMissView {
  stubId: string;
  title: string;
  distance: number;
  /** Parts that do not match or that only the server can judge. */
  differences: DiffSection[];
  /** Names of the parts that match. */
  matching: string[];
}

/** The stubs closest to an unmatched request and what keeps each of them from matching. */
@Component({
  selector: "wm-near-misses",
  templateUrl: "./near-misses.component.html",
  styleUrls: ["./near-misses.component.scss"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class NearMissesComponent implements OnChanges, OnDestroy {
  @Input()
  request?: LoggedRequest;

  /** Undefined while loading. */
  nearMisses?: NearMissView[];
  failed = false;

  private loadedId?: string;
  private load$ = new Subject<LoggedRequest | undefined>();
  private ngUnsubscribe = new Subject<void>();

  constructor(private wiremockService: WiremockService) {
    this.load$
      .pipe(
        switchMap(request =>
          request
            ? this.wiremockService.findNearMisses(request).pipe(
                map(nearMisses => nearMisses.map(nearMiss => NearMissesComponent.toView(nearMiss, request))),
                catchError(() => of(null))
              )
            : of([])
        ),
        takeUntil(this.ngUnsubscribe)
      )
      .subscribe(views => {
        this.failed = views === null;
        this.nearMisses = views ?? [];
      });
  }

  ngOnChanges(changes: SimpleChanges): void {
    // The journal reloads on every request. Only a different selection needs new near misses.
    if (changes["request"] && this.request?.getId() !== this.loadedId) {
      this.refresh();
    }
  }

  refresh() {
    this.loadedId = this.request?.getId();
    this.nearMisses = undefined;
    this.failed = false;
    this.load$.next(this.request);
  }

  ngOnDestroy(): void {
    this.ngUnsubscribe.next();
    this.ngUnsubscribe.complete();
  }

  private static toView(nearMiss: NearMiss, request: LoggedRequest): NearMissView {
    const stub = nearMiss.stubMapping || {};
    const sections = NearMissDiff.of(stub, request);
    return {
      stubId: stub.id || stub.uuid,
      title: stub.name || NearMissesComponent.describe(stub.request || {}),
      distance: nearMiss.matchResult?.distance,
      differences: sections.filter(section => section.status !== "match"),
      matching: sections.filter(section => section.status === "match").map(section => section.part),
    };
  }

  private static describe(pattern: any): string {
    const url =
      pattern.url ?? pattern.urlPath ?? pattern.urlPattern ?? pattern.urlPathPattern ?? pattern.urlPathTemplate ?? "*";
    return `${pattern.method || "ANY"} ${url}`;
  }
}
