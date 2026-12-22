import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  inject,
  Input,
  OnChanges,
  OnDestroy,
  Output,
} from "@angular/core";
import { HttpErrorResponse, HttpHeaders, HttpResponse } from "@angular/common/http";
import { EMPTY, Observable, of, Subscription, throwError } from "rxjs";
import { catchError, filter, switchMap, tap } from "rxjs/operators";
import { StubJson, toText } from "../../model/stub-form/json-tree";
import { WiremockService } from "../../services/wiremock.service";
import { parseRequest, RawRequest, requestFor } from "./raw-request";

interface TestResult {
  /** 0 without an answer. */
  status: number;
  /** The mapping that answered. */
  mappingId?: string;
  /** False when it is unknown which mapping answered. */
  known: boolean;
  duration: number;
  headers: { name: string; value: string }[];
  body: string;
  language: string;
}

/** As the browser sends it. */
const encodedUrl = (path: string): string => {
  const { pathname, search } = new URL(location.origin + (path.startsWith("/") ? path : "/" + path));
  return pathname + search;
};

const languageOf = (contentType: string | null): string =>
  ["json", "xml"].find(language => (contentType ?? "json").includes(language)) ?? "text";

/** Other requests can arrive between the answer and the look into the journal. */
const JOURNAL_LIMIT = 20;

/** Sends a request to WireMock and shows below Send what came back. */
@Component({
  selector: "wm-mapping-test",
  templateUrl: "./mapping-test.component.html",
  styleUrls: ["./mapping-test.component.scss"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class MappingTestComponent implements OnChanges, OnDestroy {
  /** The mapping as the server has it. */
  @Input({ required: true }) stub!: StubJson;
  @Input({ required: true }) mappingId!: string;
  @Input() titleOf: (id: string) => string = id => id;

  @Output() closed = new EventEmitter<void>();

  private readonly wiremockService = inject(WiremockService);

  request = "";
  /** What the mapping suggested. Anything else is typed and stays. */
  private suggested = "";
  error?: string;
  result?: TestResult;
  private sending?: Subscription;

  ngOnChanges(): void {
    if (this.request === this.suggested) {
      this.request = requestFor(this.stub);
      this.suggested = this.request;
    }
  }

  ngOnDestroy(): void {
    this.sending?.unsubscribe();
  }

  get matched(): boolean {
    return this.result?.mappingId === this.mappingId;
  }

  send(): void {
    const request = parseRequest(this.request);
    this.sending?.unsubscribe();
    this.result = undefined;
    this.error = "error" in request ? request.error : undefined;
    if ("error" in request) {
      return;
    }
    const start = performance.now();
    this.sending = this.wiremockService
      .test(request.url, request.method, request.body, request.headers)
      .pipe(
        filter(event => event instanceof HttpResponse),
        catchError((err: HttpErrorResponse) =>
          err instanceof HttpErrorResponse && err.status ? of(err) : throwError(() => err)
        ),
        switchMap(response => {
          this.result = this.resultOf(response, Math.round(performance.now() - start));
          return this.result.mappingId ? EMPTY : this.lookUp(this.result, request);
        })
      )
      .subscribe({ error: err => (this.error = err.message) });
  }

  private resultOf(response: HttpResponse<unknown> | HttpErrorResponse, duration: number): TestResult {
    const body = response instanceof HttpResponse ? response.body : (response.error?.text ?? response.error);
    const mappingId = response.headers.get("matched-stub-id") ?? undefined;
    return {
      status: response.status,
      mappingId,
      known: !!mappingId,
      duration,
      headers: this.headersOf(response.headers),
      body: typeof body === "string" ? body : body ? toText(body) : "",
      language: languageOf(response.headers.get("content-type")),
    };
  }

  /** The answer of a proxied service does not name the mapping, the journal does. */
  private lookUp(result: TestResult, { url, method }: RawRequest): Observable<unknown> {
    const encoded = encodedUrl(url);
    return this.wiremockService.getRequests(JOURNAL_LIMIT).pipe(
      tap(({ requests }) => {
        const event = requests.find(({ request }) => request.method === method && encodedUrl(request.url) === encoded);
        result.known = !!event;
        // an unmatched request has a mapping there as well, one that does not exist
        result.mappingId = event?.wasMatched ? event.stubMapping?.uuid : undefined;
      }),
      // without the journal it stays unknown
      catchError(() => EMPTY)
    );
  }

  private headersOf(headers: HttpHeaders): TestResult["headers"] {
    return headers.keys().map(name => ({ name, value: headers.getAll(name)!.join(", ") }));
  }
}
