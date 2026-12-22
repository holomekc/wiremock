import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  inject,
  Input,
  OnChanges,
  OnDestroy,
  SimpleChanges,
} from "@angular/core";
import { Subject, of } from "rxjs";
import { catchError, map, switchMap, takeUntil } from "rxjs/operators";
import { LoggedRequest } from "../../model/wiremock/logged-request";
import { NearMiss } from "../../model/wiremock/near-miss";
import { DiffSection, NearMissDiff } from "../../services/near-miss-diff";
import { WiremockService } from "../../services/wiremock.service";

export interface Difference extends DiffSection {
  /** Of an expected JSON or XML body: shown formatted, without its operator. */
  expectedBody?: { operator: string; text: string };
  /** The received value is a body. */
  receivedBody: boolean;
}

export interface NearMissView {
  stubId: string;
  title: string;
  distance: number;
  /** Parts that do not match or that only the server can judge. */
  differences: Difference[];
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
  /** Id of the mapping whose differences are shown below the closest one. */
  open?: string;

  private readonly wiremockService = inject(WiremockService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private loadedId?: string;
  private load$ = new Subject<LoggedRequest | undefined>();
  private ngUnsubscribe = new Subject<void>();

  constructor() {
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
        this.changeDetector.markForCheck();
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
    this.open = undefined;
    this.failed = false;
    this.load$.next(this.request);
  }

  mismatches(nearMiss: NearMissView): number {
    return nearMiss.differences.filter(difference => difference.status === "mismatch").length;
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
      distance: Number(nearMiss.matchResult?.distance),
      differences: sections
        .filter(section => section.status !== "match")
        .map(section => NearMissesComponent.toDifference(section, request)),
      matching: sections.filter(section => section.status === "match").map(section => section.part),
    };
  }

  private static toDifference(section: DiffSection, request: LoggedRequest): Difference {
    const [, operator, text] = /^(equalToJson|equalToXml) ([\s\S]*)$/.exec(section.expected) ?? [];
    return {
      ...section,
      expectedBody: operator ? { operator, text: text.replace(/^"([\s\S]*)"$/, "$1") } : undefined,
      receivedBody: section.part === "Body" && !!request.body,
    };
  }

  private static describe(pattern: any): string {
    const url =
      pattern.url ?? pattern.urlPath ?? pattern.urlPattern ?? pattern.urlPathPattern ?? pattern.urlPathTemplate ?? "*";
    return `${pattern.method || "ANY"} ${url}`;
  }
}
