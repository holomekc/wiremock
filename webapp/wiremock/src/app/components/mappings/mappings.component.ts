import {
  Component,
  HostBinding,
  HostListener,
  Optional,
  OnDestroy,
  OnInit,
  ViewChild,
  ChangeDetectionStrategy,
} from "@angular/core";
import { LoginService } from "../../services/login.service";
import { WiremockService } from "../../services/wiremock.service";
import { ListStubMappingsResult } from "../../model/wiremock/list-stub-mappings-result";
import { UtilService } from "../../services/util.service";
import { StubMapping } from "../../model/wiremock/stub-mapping";
import { WebSocketService } from "../../services/web-socket.service";
import { WebSocketListener } from "../../interfaces/web-socket-listener";
import {
  buffer,
  catchError,
  concatMap,
  debounceTime,
  filter,
  map,
  share,
  switchMap,
  takeUntil,
  tap,
} from "rxjs/operators";
import { EMPTY, forkJoin, from, merge, Observable, of } from "rxjs";
import { MappingChanges } from "./mapping-changes";
import { MappingHelperService } from "./mapping-helper.service";
import { Message, MessageService, MessageType } from "../message/message.service";
import { Item } from "../../model/wiremock/item";
import { Subject } from "rxjs/internal/Subject";
import { ProxyConfig } from "../../model/wiremock/proxy-config";
import { Tab, TabSelectionService } from "../../services/tab-selection.service";
import { AutoRefreshService } from "../../services/auto-refresh.service";
import { CodeEditorComponent } from "../code-editor/code-editor.component";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { FileNameComponent } from "../../dialogs/file-name/file-name.component";
import { ConfirmDialogComponent } from "../../dialogs/confirm-dialog/confirm-dialog.component";
import { ImportMappingsComponent } from "../../dialogs/import-mappings/import-mappings.component";
import { ImportOptions, MappingTransfer } from "../../model/wiremock/mapping-transfer";

@Component({
  selector: "wm-mappings",
  templateUrl: "./mappings.component.html",
  styleUrls: ["./mappings.component.scss"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class MappingsComponent implements OnInit, OnDestroy, WebSocketListener {
  private static COPY_FAILURE = "Was not able to copy. Details in log";
  private static ACTION_FAILURE_PREFIX = "Action not possible: ";

  @HostBinding("class") classes = "wmHolyGrailBody column";

  /** A file is dragged over the page and would be imported on drop. */
  @HostBinding("class.wmImportDropActive") importDropActive = false;

  @ViewChild("editor") editor!: CodeEditorComponent;

  private ngUnsubscribe: Subject<boolean> = new Subject();
  private refresh$: Subject<MappingChanges> = new Subject();

  result?: ListStubMappingsResult;

  activeItemId?: string;
  bodyFileName?: string;

  editorText?: string;
  currentMappingText?: string;

  editMode?: State;
  State = State;

  codeOptions = UtilService.aceWriteOptions();
  codeReadOnlyOptions = UtilService.aceReadOnlyOptions();

  RAW = Tab.RAW;

  NEW = State.NEW;
  NORMAL = State.NORMAL;
  EDIT = State.EDIT;

  constructor(
    private wiremockService: WiremockService,
    private webSocketService: WebSocketService,
    private messageService: MessageService,
    private tabSelectionService: TabSelectionService,
    private autoRefreshService: AutoRefreshService,
    private modalService: NgbModal,
    @Optional() private loginService?: LoginService
  ) {}

  ngOnInit() {
    const messages$ = this.webSocketService.observeMessages("mappings").pipe(
      filter(() => this.autoRefreshService.isAutoRefreshEnabled()),
      share()
    );

    // One refresh round per burst of events, rounds strictly one after another so that a slow
    // round never overwrites the result of a later one.
    merge(messages$.pipe(buffer(messages$.pipe(debounceTime(100))), map(MappingChanges.merge)), this.refresh$)
      .pipe(
        concatMap(changes => this.refresh(changes)),
        takeUntil(this.ngUnsubscribe)
      )
      .subscribe();

    this.editMode = State.NORMAL;
    this.loadMappings();
  }

  private loadMappings() {
    this.refresh$.next(MappingChanges.full());
  }

  private refresh(changes: MappingChanges): Observable<unknown> {
    const current = this.result;
    if (changes.full || !current) {
      return this.loadAllMappings();
    }

    const upserts = [...changes.upserts];
    const loaded$: Observable<StubMapping[]> =
      upserts.length === 0
        ? of([])
        : this.loadProxyConfig().pipe(
            switchMap(proxyConfig =>
              forkJoin(upserts.map(id => this.wiremockService.getMapping(id))).pipe(
                map(mappings => mappings.map(mapping => new StubMapping().deserialize(mapping, proxyConfig)))
              )
            )
          );

    return loaded$.pipe(
      tap(loaded => {
        this.result = current.withMappings(changes.apply(current.mappings, loaded));
      }),
      catchError(() => this.loadAllMappings())
    );
  }

  private loadAllMappings(): Observable<unknown> {
    return this.loadProxyConfig().pipe(
      switchMap(proxyConfig =>
        this.wiremockService.getMappings().pipe(
          tap(data => {
            this.result = new ListStubMappingsResult().deserialize(data, proxyConfig);
          })
        )
      ),
      catchError(err => {
        UtilService.showErrorMessage(this.messageService, err);
        return EMPTY;
      })
    );
  }

  private loadProxyConfig(): Observable<ProxyConfig | undefined> {
    return this.wiremockService.getProxyConfig().pipe(
      map(proxyData => new ProxyConfig().deserialize(proxyData)),
      catchError(() => {
        console.log("Could not load proxy config. Proxy feature deactivated");
        return of(undefined);
      })
    );
  }

  editorValueChange(value: string) {
    this.editorText = value;
  }

  newMapping() {
    this.currentMappingText = this.editorText;
    this.editMode = State.NEW;
    this.tabSelectionService.selectTab(Tab.RAW);
    this.editorText = UtilService.prettify(UtilService.itemModelStringify(StubMapping.createEmpty()));
  }

  saveNewMapping() {
    if (this.editorText) {
      this.wiremockService.saveNewMapping(this.editorText).subscribe({
        next: data => {
          this.activeItemId = data.getId();
          this.messageService.setMessage(new Message("save successful", MessageType.INFO));
        },
        error: err => {
          UtilService.showErrorMessage(this.messageService, err);
        },
      });
      this.editMode = State.NORMAL;
    }
  }

  editMapping(item: Item) {
    this.currentMappingText = this.editorText;
    this.editorText = UtilService.prettify(item.getCode());
    this.editMode = State.EDIT;
    this.tabSelectionService.selectTab(Tab.RAW);
  }

  saveEditMapping(item: Item) {
    if (this.editorText) {
      this.wiremockService.saveMapping(item.getId(), this.editorText).subscribe({
        next: data => {
          this.activeItemId = data.getId();
          this.messageService.setMessage(new Message("save successful", MessageType.INFO));
        },
        error: err => {
          UtilService.showErrorMessage(this.messageService, err);
        },
      });
      this.editMode = State.NORMAL;
    }
  }

  onActiveItemChange(item: Item) {
    if (item) {
      this.editorText = item.getCode();
      this.bodyFileName = item.getBodyFileName();
    } else {
      this.editorText = "";
      this.bodyFileName = undefined;
    }
    this.editMode = State.NORMAL;
  }

  removeMapping(item: Item) {
    ConfirmDialogComponent.open(this.modalService, {
      title: "Remove mapping",
      message: `Remove mapping "${item.getTitle()}"?`,
      confirmLabel: "Remove",
    })
      .pipe(switchMap(() => this.wiremockService.deleteMapping(item.getId())))
      .subscribe({
        next: () => {
          // do nothing
        },
        error: err => {
          UtilService.showErrorMessage(this.messageService, err);
        },
      });
  }

  saveMappings() {
    this.wiremockService.saveMappings().subscribe({
      next: () => {
        // do nothing
      },
      error: err => {
        UtilService.showErrorMessage(this.messageService, err);
      },
    });
  }

  resetMappings() {
    ConfirmDialogComponent.open(this.modalService, {
      title: "Reset mappings",
      message: "Reset the mappings to the ones in the mapping files? Mappings that only exist in memory are removed.",
      confirmLabel: "Reset mappings",
    })
      .pipe(switchMap(() => this.wiremockService.resetMappings()))
      .subscribe({
        next: () => {
          // do nothing
        },
        error: err => {
          UtilService.showErrorMessage(this.messageService, err);
        },
      });
  }

  removeAllMappings() {
    const count = this.result?.mappings.length ?? 0;
    ConfirmDialogComponent.open(this.modalService, {
      title: "Remove all mappings",
      message: `Remove all ${count} mapping${count === 1 ? "" : "s"}?`,
      confirmLabel: "Remove all",
    })
      .pipe(switchMap(() => this.wiremockService.deleteAllMappings()))
      .subscribe({
        next: () => {
          this.messageService.setMessage(new Message("All mappings removed", MessageType.INFO));
        },
        error: err => {
          UtilService.showErrorMessage(this.messageService, err);
        },
      });
  }

  resetAllScenarios() {
    ConfirmDialogComponent.open(this.modalService, {
      title: "Reset scenarios",
      message: "Reset all scenarios to their initial state?",
      confirmLabel: "Reset scenarios",
    })
      .pipe(switchMap(() => this.wiremockService.resetScenarios()))
      .subscribe({
        next: () => {
          this.messageService.setMessage(new Message("Reset of all scenarios successful", MessageType.INFO));
        },
        error: err => {
          UtilService.showErrorMessage(this.messageService, err);
        },
      });
  }

  // ##### IMPORT / EXPORT #####
  exportAllMappings() {
    this.downloadMappings("all");
  }

  exportMapping(item: Item) {
    this.downloadMappings(item.getTitle() || item.getId(), [item.getId()]);
  }

  private downloadMappings(scope: string, ids?: string[]) {
    this.wiremockService.downloadMappings(scope, ids).subscribe({
      error: err => UtilService.showErrorMessage(this.messageService, err),
    });
  }

  onImportFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // allow to choose the same file again
    input.value = "";
    if (file) {
      this.importMappingsFromFile(file);
    }
  }

  /** Preview of the file, options, confirmation if mappings get removed, then POST /__admin/mappings/import. */
  importMappingsFromFile(file: File) {
    from(file.text())
      .pipe(
        map(text => MappingTransfer.parseImport(text)),
        catchError(err => {
          this.messageService.setMessage(
            new Message(`Cannot import "${file.name}": ${err.message ?? err}`, MessageType.ERROR, 10000)
          );
          return EMPTY;
        }),
        switchMap(mappings => {
          const existingIds = (this.result?.mappings ?? []).map(mapping => mapping.getId());
          return ImportMappingsComponent.open(this.modalService, file.name, mappings, existingIds).pipe(
            switchMap(options => this.confirmImport(mappings, existingIds, options)),
            switchMap(options =>
              this.wiremockService
                .importMappings(MappingTransfer.importBody(mappings, options))
                .pipe(map(() => mappings.length))
            )
          );
        })
      )
      .subscribe({
        next: count => {
          this.messageService.setMessage(
            new Message(`Imported ${count} mapping${count === 1 ? "" : "s"} from "${file.name}"`, MessageType.INFO)
          );
        },
        error: err => {
          this.messageService.setMessage(
            new Message(
              `Import of "${file.name}" failed: ${MappingsComponent.serverError(err)}`,
              MessageType.ERROR,
              10000
            )
          );
        },
      });
  }

  private confirmImport(mappings: any[], existingIds: string[], options: ImportOptions): Observable<ImportOptions> {
    if (!options.deleteAllNotInImport) {
      return of(options);
    }
    const removed = MappingTransfer.preview(mappings, existingIds).notInImport.length;
    return ConfirmDialogComponent.open(this.modalService, {
      title: "Import and remove mappings",
      message: `Import ${mappings.length} mapping${mappings.length === 1 ? "" : "s"} and remove ${removed} existing mapping${
        removed === 1 ? "" : "s"
      } that ${removed === 1 ? "is" : "are"} not in the file?`,
      confirmLabel: "Import and remove",
    }).pipe(map(() => options));
  }

  /** The details of a WireMock admin error response ({"errors": [{title, detail}]}) or the plain message. */
  private static serverError(err: any): string {
    const errors = err?.error?.errors;
    if (Array.isArray(errors) && errors.length > 0) {
      return errors.map((e: any) => [e.title, e.detail].filter(Boolean).join(": ")).join("\n");
    }
    if (typeof err?.error === "string" && err.error.length > 0) {
      return err.error;
    }
    return err?.message ?? String(err);
  }

  private isEditing(): boolean {
    return this.editMode === State.EDIT || this.editMode === State.NEW;
  }

  private acceptsDrop(event: DragEvent): boolean {
    return !this.isEditing() && !this.loginService?.isReadOnly() && MappingsComponent.hasFiles(event);
  }

  private static hasFiles(event: DragEvent): boolean {
    return Array.from(event.dataTransfer?.types ?? []).includes("Files");
  }

  @HostListener("dragover", ["$event"])
  onDragOver(event: DragEvent) {
    if (this.acceptsDrop(event)) {
      event.preventDefault();
      this.importDropActive = true;
    }
  }

  @HostListener("dragleave", ["$event"])
  onDragLeave(event: DragEvent) {
    // leaving into a child element is no leave
    if (!event.relatedTarget || !(event.currentTarget as Node | null)?.contains(event.relatedTarget as Node)) {
      this.importDropActive = false;
    }
  }

  @HostListener("drop", ["$event"])
  onDrop(event: DragEvent) {
    this.importDropActive = false;
    if (!this.acceptsDrop(event)) {
      return;
    }
    event.preventDefault();
    const file = event.dataTransfer?.files?.[0];
    if (file) {
      this.importMappingsFromFile(file);
    }
  }

  onMessage(): void {
    this.loadMappings();
  }

  // ##### HELPER #####
  private showHelperErrorMessage(err: any) {
    this.messageService.setMessage(
      new Message(
        err.name + ": message=" + err.message + ", lineNumber=" + err.lineNumber + ", columnNumber=" + err.columnNumber,
        MessageType.ERROR
      )
    );
  }

  getMappingForHelper(): StubMapping | undefined {
    if (this.editorText) {
      try {
        return JSON.parse(this.editorText);
      } catch (err) {
        this.showHelperErrorMessage(err);
      }
    }
    return undefined;
  }

  private setMappingForHelper(mapping?: StubMapping): void {
    if (UtilService.isUndefined(mapping)) {
      return;
    }
    try {
      this.editorText = UtilService.prettify(UtilService.itemModelStringify(mapping));
    } catch (err) {
      this.showHelperErrorMessage(err);
    }
  }

  helpersAddFolder(): void {
    this.setMappingForHelper(MappingHelperService.helperAddFolder(this.getMappingForHelper()));
  }

  helpersAddComment(): void {
    this.setMappingForHelper(MappingHelperService.helperAddComment(this.getMappingForHelper()));
  }

  helpersAddDelay(): void {
    this.setMappingForHelper(MappingHelperService.helperAddDelay(this.getMappingForHelper()));
  }

  helpersAddPriority(): void {
    this.setMappingForHelper(MappingHelperService.helperAddPriority(this.getMappingForHelper()));
  }

  helpersAddHeaderRequest(): void {
    this.setMappingForHelper(MappingHelperService.helperAddHeaderRequest(this.getMappingForHelper()));
  }

  helpersAddHeaderResponse(): void {
    this.setMappingForHelper(MappingHelperService.helperAddHeaderResponse(this.getMappingForHelper()));
  }

  helpersAddScenario() {
    this.setMappingForHelper(MappingHelperService.helperAddScenario(this.getMappingForHelper()));
  }

  helpersToJsonBody() {
    try {
      this.setMappingForHelper(MappingHelperService.helperToJsonBody(this.getMappingForHelper()));
    } catch (err) {
      this.messageService.setMessage(
        new Message(MappingsComponent.ACTION_FAILURE_PREFIX + "Probably no json", MessageType.ERROR)
      );
    }
  }

  helpersAddProxyUrl() {
    this.setMappingForHelper(MappingHelperService.helperAddProxyBaseUrl(this.getMappingForHelper()));
  }

  helpersAddRemoveProxyPathPrefix() {
    this.setMappingForHelper(MappingHelperService.helperAddRemoveProxyPathPrefix(this.getMappingForHelper()));
  }

  helpersAddProxyHeader() {
    this.setMappingForHelper(MappingHelperService.helperAddAdditionalProxyRequestHeaders(this.getMappingForHelper()));
  }

  helpersAddTransformer() {
    this.setMappingForHelper(MappingHelperService.helperAddResponseTemplatingTransformer(this.getMappingForHelper()));
  }

  helpersAddWebhook() {
    this.setMappingForHelper(MappingHelperService.helperAddWebhook(this.getMappingForHelper()));
  }

  ngOnDestroy(): void {
    this.ngUnsubscribe.next(true);
    this.ngUnsubscribe.complete();
  }

  helpersCopyJsonPath() {
    if (UtilService.copyToClipboard("{{jsonPath request.body '$.'}}")) {
      this.messageService.setMessage(new Message("jsonPath copied to clipboard", MessageType.INFO));
    } else {
      this.messageService.setMessage(new Message(MappingsComponent.COPY_FAILURE, MessageType.ERROR));
    }
  }

  helpersCopyXpath() {
    if (UtilService.copyToClipboard("{{xPath request.body '/'}}")) {
      this.messageService.setMessage(new Message("xPath copied to clipboard", MessageType.INFO));
    } else {
      this.messageService.setMessage(new Message(MappingsComponent.COPY_FAILURE, MessageType.ERROR));
    }
  }

  helpersCopySoap() {
    if (UtilService.copyToClipboard("{{soapXPath request.body '/'}}")) {
      this.messageService.setMessage(new Message("soapXPath copied to clipboard", MessageType.INFO));
    } else {
      this.messageService.setMessage(new Message(MappingsComponent.COPY_FAILURE, MessageType.ERROR));
    }
  }

  editViaKeyboard($event: Event, activeItem?: Item) {
    if (activeItem && (!activeItem.isProxy() || activeItem.isProxyEnabled())) {
      if (this.editMode === State.NORMAL) {
        this.editMapping(activeItem);
      }
    }

    $event.stopPropagation();
    return false;
  }

  abortViaKeyboard($event: Event) {
    if (this.editMode === State.EDIT || this.editMode === State.NEW) {
      this.editMode = State.NORMAL;
    }

    $event.stopPropagation();
    return false;
  }

  saveViaKeyboard($event: Event, activeItem?: Item) {
    if (activeItem) {
      if (this.editMode === State.NEW) {
        this.saveNewMapping();
      } else if (this.editMode === State.EDIT) {
        this.saveEditMapping(activeItem);
      }
    }

    $event.stopPropagation();
    return false;
  }

  cancelEditing() {
    this.editMode = State.NORMAL;
    this.editorText = this.currentMappingText;
  }

  downloadFile() {
    if (this.bodyFileName) {
      this.wiremockService.downloadFile(this.bodyFileName).subscribe({
        error: err => {
          this.messageService.setMessage(new Message(`Download failed.\n${err.message}`, MessageType.ERROR));
        },
      });
    }
  }

  uploadFile(event: any) {
    const fileList = event.target.files as FileList;

    if (fileList && fileList.length > 0) {
      const file = fileList[0];

      FileNameComponent.open(this.modalService, file.name)
        .pipe(
          switchMap(fileName => this.wiremockService.uploadFile(file, fileName).pipe(map(() => fileName))),
          tap(fileName => {
            if (this.editorText) {
              this.setMappingForHelper(
                MappingHelperService.helperSetBodyFileName(this.getMappingForHelper(), fileName)
              );
            }
          })
        )
        .subscribe({
          next: () => {
            this.messageService.setMessage(new Message(`File "${file.name}" uploaded.`, MessageType.INFO));
          },
          error: err => {
            this.messageService.setMessage(
              new Message(`File upload failed.\n${err.message || err}`, MessageType.ERROR)
            );
          },
        });
    }
  }

  deleteFile() {
    if (this.bodyFileName) {
      const fileName = this.bodyFileName;
      ConfirmDialogComponent.open(this.modalService, {
        title: "Delete file",
        message: `Delete file "${fileName}"? This cannot be undone.`,
      })
        .pipe(switchMap(() => this.wiremockService.deleteFile(fileName)))
        .subscribe({
          next: () => {
            this.messageService.setMessage(new Message(`File "${fileName}" deleted.`, MessageType.INFO));
            if (this.editorText) {
              this.setMappingForHelper(MappingHelperService.helperRemoveBodyFileName(this.getMappingForHelper()));
            }
          },
          error: err => {
            this.messageService.setMessage(
              new Message(`File deletion failed.\n${err.message || err}`, MessageType.ERROR)
            );
          },
        });
    }
  }
}

export enum State {
  NORMAL,
  EDIT,
  NEW,
}
