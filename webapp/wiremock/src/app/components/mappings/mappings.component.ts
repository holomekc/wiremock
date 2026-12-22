import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  HostBinding,
  HostListener,
  inject,
  Injector,
  OnDestroy,
  OnInit,
  ViewChild,
} from "@angular/core";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { EMPTY, forkJoin, merge, Observable, of, Subject } from "rxjs";
import {
  buffer,
  catchError,
  concatMap,
  debounceTime,
  defaultIfEmpty,
  filter,
  finalize,
  map,
  share,
  shareReplay,
  switchMap,
  takeUntil,
  tap,
} from "rxjs/operators";
import { ConfirmDialogComponent } from "../../dialogs/confirm-dialog/confirm-dialog.component";
import { UnsavedChanges } from "../../interfaces/unsaved-changes";
import { copy, ensure, put, read, StubJson } from "../../model/stub-form/json-tree";
import { getUrl, URL_TYPES } from "../../model/stub-form/request-form";
import { getOption } from "../../model/stub-form/stub-options";
import { Item } from "../../model/wiremock/item";
import { ListStubMappingsResult } from "../../model/wiremock/list-stub-mappings-result";
import { ProxyConfig } from "../../model/wiremock/proxy-config";
import { StubMapping } from "../../model/wiremock/stub-mapping";
import { AutoRefreshService } from "../../services/auto-refresh.service";
import { LoginService } from "../../services/login.service";
import { ProxySwitched, ProxySwitchService } from "../../services/proxy-switch.service";
import { UtilService } from "../../services/util.service";
import { WebSocketService } from "../../services/web-socket.service";
import { WiremockService } from "../../services/wiremock.service";
import { PaneService } from "../../ui/pane.service";
import { SegComponent } from "../../ui/seg.component";
import { LayoutComponent } from "../layout/layout.component";
import { Message, MessageService, MessageType } from "../message/message.service";
import { MappingChanges } from "./mapping-changes";
import { EditorView, MappingEditor } from "./mapping-editor";
import { MappingListActions, serverError } from "./mapping-list-actions.service";

const METHODS = ["ANY", "GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

/** Stays after a restart, as everything that is saved in the webapp should. */
const NEW_MAPPING: StubJson = {
  request: { method: "GET", urlPath: "" },
  response: { status: 200 },
  persistent: true,
};

type DetailView = EditorView | "Test";

/** A mapping as the server has it, with the state of its proxy. */
interface Saved {
  source: StubJson;
  proxyOn: boolean;
}

@Component({
  selector: "wm-mappings",
  templateUrl: "./mappings.component.html",
  styleUrls: ["./mappings.component.scss"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class MappingsComponent implements OnInit, OnDestroy, UnsavedChanges {
  @HostBinding("class") classes = "wmHolyGrailBody column";

  /** A file is dragged over the page and would be imported on drop. */
  @HostBinding("class.wmImportDropActive") importDropActive = false;

  @ViewChild(LayoutComponent) private layout?: LayoutComponent;

  protected readonly actions = inject(MappingListActions);
  private readonly wiremockService = inject(WiremockService);
  private readonly proxySwitch = inject(ProxySwitchService);
  private readonly webSocketService = inject(WebSocketService);
  private readonly messageService = inject(MessageService);
  private readonly autoRefreshService = inject(AutoRefreshService);
  private readonly modalService = inject(NgbModal);
  private readonly loginService = inject(LoginService);
  private readonly pane = inject(PaneService);
  private readonly injector = inject(Injector);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly ngUnsubscribe = new Subject<void>();
  private readonly refresh$ = new Subject<MappingChanges>();

  protected readonly views: readonly DetailView[] = ["Form", "JSON"];
  protected readonly viewsAndTest: readonly DetailView[] = [...this.views, "Test"];
  protected readonly urlTypes = URL_TYPES;
  protected readonly codeOptions = UtilService.editorWriteOptions();
  protected readonly codeReadOnlyOptions = UtilService.editorReadOnlyOptions();

  result?: ListStubMappingsResult;
  /** Undefined when the server does not know the proxy feature. */
  private proxyConfig?: ProxyConfig;

  /** The mapping in the detail. */
  editor?: MappingEditor;
  protected testOpen = false;
  /** The test was opened for this mapping. */
  protected testUsed = false;
  private saving = false;
  private leaving$?: Observable<boolean>;
  /** Where Discard of a new mapping leads. */
  private previousId?: string;

  constructor() {
    let wasOpen = false;
    effect(() => {
      const open = this.pane.detailOpen();
      if (wasOpen && !open && this.pane.isPhone()) {
        this.onBackToList();
      }
      wasOpen = open;
    });
  }

  get readOnly(): boolean {
    return this.loginService.isReadOnly();
  }

  get dirty(): boolean {
    return !!this.editor?.dirty;
  }

  get detached(): boolean {
    return !!this.editor && !this.editor.id;
  }

  // ##### LOADING #####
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

    this.proxySwitch.switched$.pipe(takeUntil(this.ngUnsubscribe)).subscribe(change => this.onProxySwitched(change));

    this.refresh$.next(MappingChanges.full());
  }

  ngOnDestroy(): void {
    this.ngUnsubscribe.next();
    this.ngUnsubscribe.complete();
  }

  private refresh(changes: MappingChanges): Observable<unknown> {
    if (changes.full || !this.result) {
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
        // saving and removing change the list as well while this round is loading
        const current = this.result!;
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
      }),
      tap(proxyConfig => (this.proxyConfig = proxyConfig))
    );
  }

  private find(id?: string): StubMapping | undefined {
    return this.result?.mappings.find(mapping => mapping.getId() === id);
  }

  protected titleOf = (id: string): string => this.find(id)?.getTitle() || id;

  // ##### SELECTION #####
  /** From the layout, which asked before if there are unsaved changes. Also after every refresh of the list. */
  onActiveItemChange(item?: Item): void {
    const mapping = item as StubMapping | undefined;
    if (!mapping) {
      this.editor = undefined;
      return;
    }
    const { source, proxyOn } = this.stateOf(mapping);
    const same = this.editor?.id === mapping.getId();
    if (same && (this.editor!.dirty || this.editor!.isSaved(source, proxyOn))) {
      this.editor!.proxySwitched(proxyOn);
      return;
    }
    if (!same) {
      this.closeTest();
    }
    this.editor = new MappingEditor(source, proxyOn, source, this.editor?.view);
  }

  /** The server keeps the URL of a switched off proxy apart from the mapping. Saving without it would lose it. */
  private stateOf(mapping: StubMapping): Saved {
    const raw = mapping.getRaw();
    const url = this.proxyConfig?.proxyConfig.get(mapping.getId());
    if (url === undefined || read(raw, ["response", "proxyBaseUrl"]) !== undefined) {
      return { source: raw, proxyOn: url === undefined };
    }
    const source = copy(raw);
    const response = ensure(source, ["response"]);
    if (response) {
      put(response, "proxyBaseUrl", url);
    }
    return { source, proxyOn: false };
  }

  /** The list switched a proxy. The mapping itself stays the same object, so the list keeps its focus. */
  private onProxySwitched({ id, on }: ProxySwitched): void {
    const mapping = this.find(id);
    if (!mapping) {
      return;
    }
    const { source } = this.stateOf(mapping);
    this.keepProxy(source, on);
    mapping.deserialize(source as StubMapping, this.proxyConfig);
    if (this.editor?.id === id) {
      this.editor.proxySwitched(on);
    }
  }

  /** Remembers what the server knows of the proxy of this mapping. */
  private keepProxy(source: StubJson, on: boolean): void {
    const id = source["id"] ?? source["uuid"];
    const url = read(source, ["response", "proxyBaseUrl"]);
    if (on || url === undefined) {
      this.proxyConfig?.proxyConfig.delete(id);
    } else {
      this.proxyConfig?.proxyConfig.set(id, url);
    }
  }

  protected get canSwitchProxy(): boolean {
    return !!this.proxyConfig;
  }

  protected switchView(seg: SegComponent<DetailView>): void {
    const view = seg.value()!;
    this.testOpen = view === "Test";
    if (view === "Test") {
      this.testUsed = true;
      return;
    }
    this.editor!.setView(view);
    // the view stays when it has text the other one cannot show
    seg.value.set(this.editor!.view);
  }

  private closeTest(): void {
    this.testOpen = false;
    this.testUsed = false;
  }

  /** Back on a phone asks through the pane and through the URL. Both get the answer of one dialog. */
  confirmLeave(): Observable<boolean> {
    return (this.leaving$ ??= ConfirmDialogComponent.open(this.modalService, {
      title: "Unsaved changes",
      message: this.editor?.form.text("name") || this.editor?.form.url() || "New mapping",
      confirmLabel: "Discard",
      cancelLabel: "Keep editing",
    }).pipe(
      map(() => true),
      defaultIfEmpty(false),
      tap(leave => leave && this.editor?.discard()),
      finalize(() => (this.leaving$ = undefined)),
      shareReplay(1)
    ));
  }

  private afterLeaving(action: () => void): void {
    if (this.dirty) {
      this.confirmLeave()
        .pipe(filter(leave => leave))
        .subscribe(action);
    } else {
      action();
    }
  }

  /** Phone: the list has no row for a new mapping, and hides the save bar. */
  private onBackToList(): void {
    if (!this.dirty) {
      this.leaveNewMapping();
      return;
    }
    this.confirmLeave().subscribe(leave => (leave ? this.leaveNewMapping() : this.pane.openDetail()));
  }

  private leaveNewMapping(): void {
    if (this.detached) {
      this.layout?.onActiveItemChange(this.find(this.previousId) ?? this.result?.mappings[0]);
    }
  }

  @HostListener("window:beforeunload", ["$event"])
  onBeforeUnload(event: Event): void {
    if (this.dirty) {
      event.preventDefault();
    }
  }

  // ##### ONE MAPPING #####
  protected newMapping(): void {
    this.afterLeaving(() => this.start(new MappingEditor(copy(NEW_MAPPING))));
  }

  protected duplicate(): void {
    this.afterLeaving(() => {
      const editor = this.editor!;
      const { id, uuid, ...stub } = copy(editor.source) as StubJson;
      const name = `${getOption(stub, "name") || getUrl(stub).value} (copy)`;
      this.start(new MappingEditor({ ...stub, name }, editor.proxyOn, {}));
    });
  }

  private start(editor: MappingEditor): void {
    this.previousId = this.editor?.id ?? this.previousId;
    const navigation = this.layout?.onActiveItemChange();
    this.closeTest();
    this.editor = editor;
    this.pane.openDetail(navigation);
    afterNextRender(
      () => {
        const name = this.element.nativeElement.querySelector<HTMLTextAreaElement>("#wmMappingName");
        name?.focus();
        name?.select();
      },
      { injector: this.injector }
    );
  }

  protected discard(): void {
    const editor = this.editor;
    if (!editor) {
      return;
    }
    editor.discard();
    if (!editor.id) {
      this.leaveNewMapping();
      this.pane.closeDetail();
      return;
    }
    // it can have changed on the server, or be gone
    this.layout?.onActiveItemChange(this.find(editor.id));
  }

  protected save(): void {
    const editor = this.editor;
    if (!editor || !editor.dirty || editor.error || this.saving || this.readOnly) {
      return;
    }
    const sent = editor.draft.text;
    const isNew = !editor.id;
    this.saving = true;
    this.send(editor, sent)
      .pipe(finalize(() => (this.saving = false)))
      .subscribe({
        next: ({ source, proxyOn }) => {
          editor.saved(source, proxyOn, sent);
          if (isNew && this.editor === editor && this.layout) {
            this.layout.activeItemId = editor.id;
          }
          this.takeOver(source, proxyOn);
          this.messageService.setMessage(new Message("Saved", MessageType.INFO));
        },
        error: err =>
          this.messageService.setMessage(new Message(`Not saved: ${serverError(err)}`, MessageType.ERROR, 10000)),
      });
  }

  private send(editor: MappingEditor, text: string): Observable<Saved> {
    const proxyOn = editor.proxyOn || !editor.hasProxy;
    const id = editor.id;
    if (id && !editor.contentDirty) {
      const change$ = proxyOn ? this.wiremockService.enableProxy(id) : this.wiremockService.disableProxy(id);
      return change$.pipe(map(() => ({ source: editor.source, proxyOn })));
    }
    // a mapping that was removed in the meantime is created again
    const saved$ =
      id && (!this.result || this.find(id))
        ? this.wiremockService.saveMapping(id, text)
        : this.wiremockService.saveNewMapping(text);
    return saved$.pipe(
      switchMap(mapping => {
        const source = mapping.getRaw();
        if (proxyOn) {
          return of({ source, proxyOn });
        }
        // saving switches the proxy on
        return this.wiremockService.disableProxy(mapping.getId()).pipe(
          map(() => ({ source, proxyOn })),
          catchError(err => {
            UtilService.showErrorMessage(this.messageService, err);
            return of({ source, proxyOn: true });
          })
        );
      })
    );
  }

  /** Shows the saved mapping in the list without waiting for a refresh, which can be switched off. */
  private takeOver(source: StubJson, proxyOn: boolean): void {
    if (!this.result) {
      return;
    }
    this.keepProxy(source, proxyOn);
    const mapping = new StubMapping().deserialize(source as StubMapping, this.proxyConfig);
    const mappings = this.result.mappings;
    this.result = this.result.withMappings(
      this.find(mapping.getId())
        ? mappings.map(current => (current.getId() === mapping.getId() ? mapping : current))
        : [mapping, ...mappings]
    );
  }

  protected remove(): void {
    const id = this.editor?.id;
    if (!id) {
      return;
    }
    ConfirmDialogComponent.open(this.modalService, {
      title: "Remove mapping",
      message: `Remove mapping "${this.titleOf(id)}"?`,
      confirmLabel: "Remove",
    })
      .pipe(switchMap(() => this.wiremockService.deleteMapping(id)))
      .subscribe({
        next: () => {
          if (this.editor?.id === id) {
            this.editor = undefined;
          }
          if (this.result) {
            this.result = this.result.withMappings(this.result.mappings.filter(mapping => mapping.getId() !== id));
          }
        },
        error: err => UtilService.showErrorMessage(this.messageService, err),
      });
  }

  protected exportMapping(): void {
    const id = this.editor?.id;
    if (id) {
      this.actions.export(this.titleOf(id), [id]);
    }
  }

  // ##### HEAD #####
  protected get method(): string {
    return getOption(this.editor!.draft.stub, "method") ?? "ANY";
  }

  protected get methods(): string[] {
    return METHODS.includes(this.method) ? METHODS : [this.method, ...METHODS];
  }

  /** The head shows the draft, which would overwrite JSON that is not valid yet. */
  protected get headReadOnly(): boolean {
    return this.readOnly || this.editor!.jsonInvalid;
  }

  private editHead(edit: (editor: MappingEditor) => void): void {
    const editor = this.editor!;
    edit(editor);
    editor.headChanged();
  }

  protected setName(name: string): void {
    this.editHead(({ form }) => form.setText("name", name));
  }

  protected setMethod(method: string): void {
    this.editHead(({ form }) => form.setText("method", method));
  }

  protected setUrl(url: string): void {
    this.editHead(({ form }) => form.setUrl(url));
  }

  protected setUrlType(type: string): void {
    this.editHead(({ form }) => form.setUrlType(URL_TYPES.find(known => known === type)));
  }

  // ##### IMPORT #####
  onImportFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // allow to choose the same file again
    input.value = "";
    if (file) {
      this.importFile(file);
    }
  }

  private importFile(file: File): void {
    this.actions.import(
      file,
      (this.result?.mappings ?? []).map(mapping => mapping.getId())
    );
  }

  private acceptsDrop(event: DragEvent): boolean {
    return !this.dirty && !this.readOnly && Array.from(event.dataTransfer?.types ?? []).includes("Files");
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
      this.importFile(file);
    }
  }
}
