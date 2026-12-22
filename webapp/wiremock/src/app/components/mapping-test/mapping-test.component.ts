import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  Input,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  ViewChild,
} from "@angular/core";
import { HttpErrorResponse, HttpHeaders, HttpResponse } from "@angular/common/http";
import { EMPTY, merge, Observable, of, Subject, Subscription, throwError } from "rxjs";
import { catchError, debounceTime, filter, switchMap, takeUntil, tap } from "rxjs/operators";
import { LoggedRequest } from "../../model/wiremock/logged-request";
import { StubJson, toText } from "../../model/stub-form/json-tree";
import { WiremockService } from "../../services/wiremock.service";
import { CodeEditorOptions } from "../code-editor/code-editor-options";
import { DiffSection, NearMissDiff } from "../../services/near-miss-diff";
import { UtilService } from "../../services/util.service";
import { WebSocketService } from "../../services/web-socket.service";
import { MessageService } from "../message/message.service";
import { contentTypeOf, RawRequest, rawRequestOf, requestFor, TestField, TestRequest } from "./test-request";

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
  /** Another mapping answered although this one matches as well. */
  outranked: boolean;
}

/** One thing the mapping asks for. */
interface Check extends DiffSection {
  /** The scenario has to be in this state first. */
  neededState?: string;
}

/** As the browser sends it. */
const encodedUrl = (path: string): string => {
  const { pathname, search } = new URL(location.origin + (path.startsWith("/") ? path : "/" + path));
  return pathname + search;
};

/** The browser sends these without a body. */
const WITHOUT_BODY = ["GET", "HEAD"];

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

const languageOf = (contentType: string | null): string =>
  ["json", "xml"].find(language => (contentType || "json").includes(language)) ?? "text";

/** Other requests can arrive between the answer and the look into the journal. */
const JOURNAL_LIMIT = 20;

/** Helps to write a request that matches, sends it to WireMock and shows what came back. */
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
  /** The mapping has changes the server does not know. */
  @Input() unsaved = false;

  @ViewChild("answer") private answer!: ElementRef<HTMLElement>;

  private readonly wiremockService = inject(WiremockService);
  private readonly webSocketService = inject(WebSocketService);
  private readonly messageService = inject(MessageService);
  private readonly injector = inject(Injector);

  protected readonly bodyOptions: CodeEditorOptions = { ...UtilService.editorWriteOptions(), showLineNumbers: false };

  request!: TestRequest;
  /** What the mapping suggested. Anything else is typed and stays. */
  private suggested = "";
  error?: string;
  result?: TestResult;
  private sending?: Subscription;

  /** Undefined while it is unknown. */
  private scenarioState?: string;
  private readonly loadScenario$ = new Subject<void>();
  private readonly ngUnsubscribe = new Subject<void>();

  private checked: { key: string; stub?: StubJson; checks: Check[] } = { key: "", checks: [] };
  /** The mapping matched this request, so everything it asks for was there. */
  private confirmed?: string;

  constructor() {
    merge(this.loadScenario$, this.webSocketService.observe("scenario").pipe(debounceTime(100)))
      .pipe(
        filter(() => !!this.neededState),
        switchMap(() => this.wiremockService.getScenarios().pipe(catchError(() => of(undefined)))),
        takeUntil(this.ngUnsubscribe)
      )
      .subscribe(result => {
        this.scenarioState = result?.scenarios.find(({ name }) => name === this.stub["scenarioName"])?.state;
      });
  }

  ngOnChanges({ stub }: SimpleChanges): void {
    if (!stub) {
      return;
    }
    this.confirmed = undefined;
    this.scenarioState = undefined;
    this.loadScenario$.next();
    if (!this.changed) {
      this.reset();
    }
  }

  ngOnDestroy(): void {
    this.sending?.unsubscribe();
    this.ngUnsubscribe.next();
    this.ngUnsubscribe.complete();
  }

  private get neededState(): string | undefined {
    return this.stub["scenarioName"] ? this.stub["requiredScenarioState"] : undefined;
  }

  protected setScenario(state: string): void {
    this.wiremockService.setScenario(this.stub["scenarioName"], state).subscribe({
      next: () => (this.scenarioState = state),
      error: err => UtilService.showErrorMessage(this.messageService, err),
    });
  }

  /** What the mapping asks for, compared with the fields. */
  private get checks(): Check[] {
    const request = JSON.stringify(this.request);
    const key = [request, this.scenarioState, this.confirmed].join("\n");
    if (this.checked.key !== key || this.checked.stub !== this.stub) {
      this.checked = { key, stub: this.stub, checks: this.compare(this.confirmed === request) };
    }
    return this.checked.checks;
  }

  private compare(confirmed: boolean): Check[] {
    const raw = rawRequestOf(this.request);
    if ("error" in raw) {
      return [];
    }
    const { method, url, headers, body } = raw;
    const request = Object.assign(new LoggedRequest(), {
      method,
      url: encodedUrl(url),
      headers,
      body: WITHOUT_BODY.includes(method) ? undefined : body,
    });
    return NearMissDiff.of(this.stub, request).map((section): Check => {
      if (section.part === "Scenario") {
        return this.scenarioCheck(section);
      }
      return confirmed ? { ...section, status: "match" } : section;
    });
  }

  private scenarioCheck(section: DiffSection): Check {
    const [state, needed] = [this.scenarioState, this.neededState];
    if (!state || !needed) {
      return section;
    }
    return state === needed
      ? { ...section, status: "match" }
      : { ...section, status: "mismatch", actual: state, neededState: needed };
  }

  protected get openChecks(): Check[] {
    return this.checks.filter(({ status }) => status !== "match");
  }

  protected get fulfilled(): string {
    return this.checks
      .filter(({ status }) => status === "match")
      .map(({ part }) => part)
      .join(", ");
  }

  protected get changed(): boolean {
    return !!this.request && JSON.stringify(this.request) !== this.suggested;
  }

  protected newField = (): TestField => ({ name: "", value: "" });

  /** Back to the request that fits the mapping. */
  protected reset(): void {
    this.request = requestFor(this.stub);
    this.suggested = JSON.stringify(this.request);
  }

  protected get methods(): string[] {
    const { method } = this.request;
    return METHODS.includes(method) ? METHODS : [method, ...METHODS];
  }

  protected get bodyLanguage(): string {
    return languageOf(contentTypeOf(this.request));
  }

  get matched(): boolean {
    return this.result?.mappingId === this.mappingId;
  }

  send(): void {
    const request = rawRequestOf(this.request);
    this.sending?.unsubscribe();
    this.result = undefined;
    this.error = "error" in request ? request.error : undefined;
    if ("error" in request) {
      this.showAnswer();
      return;
    }
    const start = performance.now();
    const sent = JSON.stringify(this.request);
    const allMatch = this.openChecks.length === 0;
    this.sending = this.wiremockService
      .test(request.url, request.method, request.body, request.headers)
      .pipe(
        filter(event => event instanceof HttpResponse),
        catchError((err: HttpErrorResponse) =>
          err instanceof HttpErrorResponse && err.status ? of(err) : throwError(() => err)
        ),
        switchMap(response => {
          this.result = this.resultOf(response, Math.round(performance.now() - start));
          this.result.outranked = allMatch;
          this.showAnswer();
          return this.result.mappingId ? of(null) : this.lookUp(this.result, request);
        }),
        tap(() => {
          this.confirmed = this.matched ? sent : undefined;
          this.loadScenario$.next();
        })
      )
      .subscribe({
        error: err => {
          this.error = err.message;
          this.showAnswer();
        },
      });
  }

  /** On a small screen it is below the request. */
  private showAnswer(): void {
    afterNextRender(() => this.answer.nativeElement.scrollIntoView({ block: "nearest" }), { injector: this.injector });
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
      outranked: false,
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
