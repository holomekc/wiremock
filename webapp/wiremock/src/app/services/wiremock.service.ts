import { Injectable } from "@angular/core";
import { environment } from "../../environments/environment";
import { HttpClient, HttpEvent, HttpHeaders, HttpParams, HttpRequest } from "@angular/common/http";
import { RecordSpec } from "../model/wiremock/record-spec";
import { Observable } from "rxjs/internal/Observable";
import { map, retry, switchMap, tap } from "rxjs/operators";
import { ResponseDefinition } from "../model/wiremock/response-definition";
import { ListStubMappingsResult } from "../model/wiremock/list-stub-mappings-result";
import { UtilService } from "./util.service";
import { StubMapping } from "../model/wiremock/stub-mapping";
import { timer } from "rxjs/internal/observable/timer";
import { FindRequestResult } from "../model/wiremock/find-request-result";
import { GetServeEventsResult } from "../model/wiremock/get-serve-events-result";
import { SnapshotRecordResult } from "../model/wiremock/snapshot-record-result";
import { ProxyConfig } from "../model/wiremock/proxy-config";
import { RecordingStatus } from "../model/wiremock/recording-status";
import { ScenarioResult } from "../model/wiremock/scenario-result";
import { fromPromise } from "rxjs/internal/observable/innerFrom";
import { FileList } from "../model/wiremock/file-list";
import { File as WmFile } from "../model/wiremock/file";
import { Version } from "../model/wiremock/version";
import { MappingTransfer, StubImport } from "../model/wiremock/mapping-transfer";
import { LoggedRequest } from "../model/wiremock/logged-request";
import { NearMiss } from "../model/wiremock/near-miss";
import { ServeEvent } from "../model/wiremock/serve-event";

@Injectable()
export class WiremockService {
  /** The journal can be huge: the request views load only the newest requests by default. */
  static readonly DEFAULT_REQUEST_LIMIT = 200;
  static readonly REQUEST_LIMITS = [200, 1000, 5000];

  private static getUrl(path: string): string {
    return environment.url + path;
  }

  /**
   * Only what would end the path is encoded. The server does not decode names in paths, so more would address another
   * name.
   */
  private static filePath(name: string): string {
    return "files/" + name.replace(/[?#]/g, encodeURIComponent);
  }

  private static scenarioPath(name: string): string {
    return `scenarios/${name.replace(/[?#/]/g, encodeURIComponent)}/state`;
  }

  private static mapBody(body: any): string | null {
    if (body === null || typeof body === "undefined") {
      return null;
    }
    return typeof body === "string" ? body : UtilService.toJson(body);
  }

  constructor(private http: HttpClient) {}

  resetAll(): Observable<ResponseDefinition> {
    return this.defaultPipe(this.http.post<ResponseDefinition>(WiremockService.getUrl("reset"), null));
  }

  getMappings(): Observable<ListStubMappingsResult> {
    return this.defaultPipe(this.http.get<ListStubMappingsResult>(WiremockService.getUrl("mappings")));
  }

  /** Raw single mapping. No retry: a missing mapping is an answer, not a hiccup. */
  getMapping(id: string): Observable<StubMapping> {
    return this.http.get<StubMapping>(WiremockService.getUrl("mappings/" + id));
  }

  saveMappings(): Observable<ResponseDefinition> {
    return this.defaultPipe(this.http.post<ResponseDefinition>(WiremockService.getUrl("mappings/save"), null));
  }

  resetMappings(): Observable<ResponseDefinition> {
    return this.defaultPipe(this.http.post<ResponseDefinition>(WiremockService.getUrl("mappings/reset"), null));
  }

  deleteAllMappings(): Observable<ResponseDefinition> {
    return this.defaultPipe(this.http.delete<ResponseDefinition>(WiremockService.getUrl("mappings")));
  }

  saveMapping(id: string, mapping: string): Observable<StubMapping> {
    return this.defaultPipe(
      this.http.put<StubMapping>(WiremockService.getUrl("mappings/" + id), WiremockService.mapBody(mapping))
    ).pipe(map(editedMapping => new StubMapping().deserialize(editedMapping)));
  }

  saveNewMapping(mapping: string): Observable<StubMapping> {
    return this.defaultPipe(
      this.http.post<StubMapping>(WiremockService.getUrl("mappings"), WiremockService.mapBody(mapping))
    ).pipe(map(newMapping => new StubMapping().deserialize(newMapping)));
  }

  /**
   * Downloads all mappings, or the ones with the given ids, as JSON file in the import format. The mappings come fresh
   * from the server, as they are. Emits the number of exported mappings.
   */
  downloadMappings(scope: string, ids?: string[]): Observable<number> {
    return this.defaultPipe(this.http.get<{ mappings: any[] }>(WiremockService.getUrl("mappings"))).pipe(
      map(result => {
        const body = MappingTransfer.exportBody(result.mappings ?? [], ids);
        UtilService.downloadFileContent(MappingTransfer.exportFileName(scope), JSON.stringify(body, null, 2));
        return body.mappings.length;
      })
    );
  }

  /** POST /__admin/mappings/import. No retry: an import with deleteAllNotInImport must not run twice. */
  importMappings(body: StubImport): Observable<void> {
    return this.http.post<void>(WiremockService.getUrl("mappings/import"), WiremockService.mapBody(body));
  }

  deleteMapping(id: string): Observable<ResponseDefinition> {
    return this.defaultPipe(this.http.delete<ResponseDefinition>(WiremockService.getUrl("mappings/" + id)));
  }

  getScenarios(): Observable<ScenarioResult> {
    return this.defaultPipe(this.http.get<ScenarioResult>(WiremockService.getUrl("scenarios")));
  }

  resetJournal(): Observable<ResponseDefinition> {
    return this.defaultPipe(this.http.delete<ResponseDefinition>(WiremockService.getUrl("requests")));
  }

  resetScenarios(): Observable<ResponseDefinition> {
    return this.defaultPipe(this.http.post<ResponseDefinition>(WiremockService.getUrl("scenarios/reset"), null));
  }

  /** Back to its first state. No body tells the server to reset. */
  resetScenario(scenario: string): Observable<ResponseDefinition> {
    return this.defaultPipe(
      this.http.put<ResponseDefinition>(WiremockService.getUrl(WiremockService.scenarioPath(scenario)), null)
    );
  }

  setScenario(scenario: string, state: string): Observable<ResponseDefinition> {
    return this.defaultPipe(
      this.http.put<ResponseDefinition>(
        WiremockService.getUrl(WiremockService.scenarioPath(scenario)),
        WiremockService.mapBody({ state })
      )
    );
  }

  /** Newest serve events first, at most limit of them, only those logged after since. Without limit the whole journal. */
  getRequests(limit?: number, since?: Date): Observable<GetServeEventsResult> {
    return this.defaultPipe(
      this.http.get<GetServeEventsResult>(WiremockService.getUrl("requests"), {
        params: WiremockService.limitParams(limit, since),
      })
    );
  }

  /** Newest unmatched requests first, at most limit of them, only those logged after since. Without limit all of them. */
  getUnmatched(limit?: number, since?: Date): Observable<FindRequestResult> {
    return this.defaultPipe(
      this.http.get<GetServeEventsResult>(WiremockService.getUrl("requests"), {
        params: WiremockService.limitParams(limit, since).set("unmatched", "true"),
      })
    ).pipe(
      map(result => {
        const unmatched = <FindRequestResult>{
          requests: result.requests.map(event => WiremockService.withServeEventId(event)),
          requestJournalDisabled: result.requestJournalDisabled,
        };
        if (result.meta) {
          unmatched.meta = result.meta;
        }
        return unmatched;
      })
    );
  }

  /** Stubs closest to a logged request, nearest first. */
  findNearMisses(request: LoggedRequest): Observable<NearMiss[]> {
    // The fields of the journal, without what the webapp added for display.
    const journalRequest = {
      url: request.url,
      absoluteUrl: request.absoluteUrl,
      method: request.method,
      clientIp: request.clientIp,
      headers: request.headers,
      cookies: request.cookies,
      body: request.body,
      bodyAsBase64: request.bodyAsBase64,
      loggedDate: request.loggedDate,
      browserProxyRequest: request.browserProxyRequest,
      protocol: request.protocol,
      multiparts: request.multiparts,
    };
    return this.defaultPipe(
      this.http.post<{ nearMisses: NearMiss[] }>(
        WiremockService.getUrl("near-misses/request"),
        WiremockService.mapBody(journalRequest)
      )
    ).pipe(map(result => result.nearMisses));
  }

  /** A logged request has no id in JSON. Its serve event's id keeps it selected when the journal reloads. */
  private static withServeEventId(event: ServeEvent): LoggedRequest {
    Object.defineProperty(event.request, "id", { value: event.id, enumerable: false, configurable: true });
    return event.request;
  }

  private static limitParams(limit?: number, since?: Date): HttpParams {
    let params = new HttpParams();
    if (limit !== undefined) {
      params = params.set("limit", limit);
    }
    return since === undefined ? params : params.set("since", since.toISOString());
  }

  startRecording(recordSpec: RecordSpec): Observable<ResponseDefinition> {
    return this.defaultPipe(
      this.http.post<ResponseDefinition>(
        WiremockService.getUrl("recordings/start"),
        WiremockService.mapBody(recordSpec)
      )
    );
  }

  stopRecording(): Observable<SnapshotRecordResult> {
    return this.defaultPipe(this.http.post<SnapshotRecordResult>(WiremockService.getUrl("recordings/stop"), null)).pipe(
      map(data => new SnapshotRecordResult().deserialize(data))
    );
  }

  snapshot(): Observable<SnapshotRecordResult> {
    return this.defaultPipe(
      this.http.post<SnapshotRecordResult>(WiremockService.getUrl("recordings/snapshot"), null)
    ).pipe(map(snapshot => new SnapshotRecordResult().deserialize(snapshot)));
  }

  getRecordingStatus(): Observable<RecordingStatus> {
    return this.defaultPipe(this.http.get<RecordingStatus>(WiremockService.getUrl("recordings/status")))

      .pipe(map((status: any) => (<any>RecordingStatus)[status.status]));
  }

  getVersion(): Observable<Version> {
    const options = {
      headers: {
        Accept: "application/json",
      },
    };
    return this.defaultPipe(
      this.http.get<Version>(WiremockService.getUrl("version"), options).pipe(
        map(v => {
          return new Version(v.version, v.guiVersion);
        })
      )
    );
  }

  shutdown(): Observable<ResponseDefinition> {
    return this.defaultPipe(this.http.post<ResponseDefinition>(WiremockService.getUrl("shutdown"), null));
  }

  getProxyConfig(): Observable<ProxyConfig> {
    return this.defaultPipe(this.http.get<ProxyConfig>(WiremockService.getUrl("proxy")));
  }

  /** Number of all unmatched requests in the journal. */
  getUnmatchedCount(): Observable<number> {
    return this.getUnmatched(1).pipe(map(result => result.meta?.total ?? result.requests.length));
  }

  enableProxy(uuid: string): Observable<any> {
    return this.defaultPipe(this.http.put<any>(WiremockService.getUrl("proxy/" + uuid), null));
  }

  disableProxy(uuid: string): Observable<any> {
    return this.defaultPipe(this.http.delete<any>(WiremockService.getUrl("proxy/" + uuid)));
  }

  getAllFiles(): Observable<FileList> {
    return this.defaultPipe(this.http.get<string[]>(WiremockService.getUrl("files"))).pipe(
      map(result => new FileList(result.map(f => new WmFile(f))))
    );
  }

  getFile(fileName: string): Observable<string> {
    return this.defaultPipe(
      this.http.get(WiremockService.getUrl(WiremockService.filePath(fileName)), { responseType: "text" })
    );
  }

  /** The bytes of a file, also for binary files. */
  getFileData(fileName: string): Observable<Blob> {
    return this.defaultPipe(
      this.http.get(WiremockService.getUrl(WiremockService.filePath(fileName)), { responseType: "blob" })
    );
  }

  downloadFile(fileName: string): Observable<Blob> {
    return this.getFileData(fileName).pipe(
      tap(body => {
        UtilService.downloadFileContent(fileName, body);
      })
    );
  }

  uploadFile(file: File, fileName?: string): Observable<any> {
    return this.defaultPipe(
      this.fileToByteArray(file).pipe(
        switchMap(data => {
          return this.http.put<any>(WiremockService.getUrl(WiremockService.filePath(fileName || file.name)), data);
        })
      )
    );
  }

  uploadFileByData(data: any, fileName: string): Observable<any> {
    return this.defaultPipe(this.http.put<any>(WiremockService.getUrl(WiremockService.filePath(fileName)), data));
  }

  private fileToByteArray(file: File): Observable<any> {
    return fromPromise(file.arrayBuffer());
  }

  deleteFile(fileName: string): Observable<void> {
    return this.defaultPipe(this.http.delete<any>(WiremockService.getUrl(WiremockService.filePath(fileName))));
  }

  test(
    path: string,
    method: string,
    body: any | undefined,

    headers: { [header: string]: string | string[] }
  ): Observable<HttpEvent<any>> {
    path = path.charAt(0) === "/" ? path.substring(1) : path;
    const url = environment.wiremockUrl + path;
    const request = new HttpRequest(method, url, body, {
      headers: new HttpHeaders(headers),
      responseType: "text",
      reportProgress: true,
    });
    return this.http.request(request);
  }

  private defaultPipe<T>(observable: Observable<T>) {
    const delay = 1_000;
    return observable.pipe(
      retry({
        count: 1,
        delay: (error, count) => {
          if (error) {
            if (error.error instanceof ErrorEvent) {
              console.error("An error occurred:", error.error.message);
            } else {
              console.error("An error occurred:", error);
            }
          }
          console.log(`Attempt ${count}: retrying in ${count * delay}ms`);
          return timer(count * delay);
        },
      })
    );
  }
}
