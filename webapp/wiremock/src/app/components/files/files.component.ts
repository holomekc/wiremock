import { Component, HostBinding, inject, OnDestroy, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { concat, EMPTY, Observable, of, Subject, throwError } from "rxjs";
import {
  catchError,
  debounceTime,
  defaultIfEmpty,
  filter,
  finalize,
  ignoreElements,
  map,
  switchMap,
  takeUntil,
} from "rxjs/operators";
import { ConfirmDialogComponent } from "../../dialogs/confirm-dialog/confirm-dialog.component";
import { FileNameComponent } from "../../dialogs/file-name/file-name.component";
import { File as WmFile } from "../../model/wiremock/file";
import { Item } from "../../model/wiremock/item";
import { AutoRefreshService } from "../../services/auto-refresh.service";
import { LoginService } from "../../services/login.service";
import { UtilService } from "../../services/util.service";
import { WebSocketService } from "../../services/web-socket.service";
import { WiremockService } from "../../services/wiremock.service";
import { PaneService } from "../../ui/pane.service";
import { Message, MessageService, MessageType } from "../message/message.service";
import { FileDraft } from "./file-draft";
import { cleanPath, findFile } from "./file-path";

const LANGUAGES: Record<string, string> = { json: "json", xml: "xml", html: "html", yaml: "yaml", yml: "yaml" };

@Component({
  selector: "wm-files",
  templateUrl: "./files.component.html",
  styleUrl: "./files.component.scss",
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  host: { "(window:beforeunload)": "onBeforeUnload($event)" },
})
export class FilesComponent implements OnInit, OnDestroy {
  @HostBinding("class") classes = "wmHolyGrailBody column";

  private readonly wiremockService = inject(WiremockService);
  private readonly messageService = inject(MessageService);
  private readonly webSocketService = inject(WebSocketService);
  private readonly autoRefreshService = inject(AutoRefreshService);
  private readonly modalService = inject(NgbModal);
  private readonly loginService = inject(LoginService);
  private readonly pane = inject(PaneService);

  /** Files on the server, and files with unsaved changes that are not there. */
  files?: WmFile[];
  /** The file to select with the next change of the files. */
  activeItemId?: string;

  file?: WmFile;
  /** Text of the selected file. Undefined while it loads. */
  draft?: FileDraft;
  language = "text";
  readOnly = false;

  readonly writeOptions = UtilService.editorWriteOptions();
  readonly readOptions = UtilService.editorReadOnlyOptions();

  private serverFiles: WmFile[] = [];
  /** Drafts with unsaved changes by the path of their file. They stay until they are saved or discarded. */
  private readonly drafts = new Map<string, FileDraft>();
  /** New files that are being saved, so the user is not asked twice. */
  private readonly creating = new Set<FileDraft>();
  /** Name of a file to select as soon as the server lists it. */
  private wanted?: string;

  private readonly reload$ = new Subject<void>();
  private readonly read$ = new Subject<WmFile>();
  private readonly ngUnsubscribe = new Subject<void>();

  ngOnInit(): void {
    this.loginService.state$
      .pipe(takeUntil(this.ngUnsubscribe))
      .subscribe(() => (this.readOnly = this.loginService.isReadOnly()));

    this.reload$
      .pipe(
        switchMap(() => this.wiremockService.getAllFiles().pipe(catchError(err => this.showError(err)))),
        takeUntil(this.ngUnsubscribe)
      )
      .subscribe(list => this.setServerFiles(list.files));

    this.read$
      .pipe(
        switchMap(file =>
          this.wiremockService.getFile(file.name).pipe(
            map(content => ({ file, content })),
            catchError(err => this.showError(err))
          )
        ),
        takeUntil(this.ngUnsubscribe)
      )
      .subscribe(({ file, content }) => this.showContent(file, content));

    this.webSocketService
      .observe("files")
      .pipe(
        filter(() => this.autoRefreshService.isAutoRefreshEnabled()),
        debounceTime(100),
        takeUntil(this.ngUnsubscribe)
      )
      .subscribe(() => this.loadFiles());

    this.loadFiles();
  }

  loadFiles() {
    this.reload$.next();
  }

  private setServerFiles(files: WmFile[]) {
    this.serverFiles = files;
    const all = this.updateFiles();
    if (this.wanted !== undefined) {
      this.activeItemId = findFile(all, this.wanted)?.path ?? this.activeItemId;
      this.wanted = undefined;
    }
  }

  /** The new array makes the tree show the marks again. */
  private updateFiles(): WmFile[] {
    const paths = new Set(this.serverFiles.map(file => file.path));
    const onlyDrafts = [...this.drafts].filter(([path]) => !paths.has(path)).map(([, draft]) => new WmFile(draft.name));
    this.files = [...this.serverFiles, ...onlyDrafts];
    this.files.forEach(file => (file.unsaved = this.drafts.has(file.path)));
    return this.files;
  }

  onActiveItemChange(item?: Item) {
    const file = item as WmFile | undefined;
    const changed = file?.path !== this.file?.path;
    this.file = file;
    this.language = LANGUAGES[file?.extension ?? ""] ?? "text";
    if (!file) {
      this.draft = undefined;
      return;
    }
    // later, because the layout reports the selection while it gets its inputs
    Promise.resolve().then(() => (this.activeItemId = this.file?.path));

    const unsaved = this.drafts.get(file.path);
    if (unsaved) {
      this.draft = unsaved;
      return;
    }
    if (changed) {
      this.draft = undefined;
    }
    this.read$.next(file);
  }

  private showContent(file: WmFile, content: string) {
    // the user can have selected another file or started to write in the meantime
    if (file.path !== this.file?.path || this.drafts.has(file.path)) {
      return;
    }
    const draft = FileDraft.of(file.name, content);
    if (this.draft && this.draft.binary === draft.binary) {
      // keeps the editor with its position
      this.draft.text = draft.text;
      this.draft.savedAs(draft.text);
    } else {
      this.draft = draft;
    }
  }

  editorValueChange(value: string) {
    if (this.draft) {
      this.draft.text = value;
      this.markDraft(this.draft);
    }
  }

  /** Keeps a draft with changes and forgets one without. */
  private markDraft(draft: FileDraft) {
    const path = new WmFile(draft.name).path;
    if (draft.dirty === this.drafts.has(path)) {
      return;
    }
    if (draft.dirty) {
      this.drafts.set(path, draft);
    } else {
      this.drafts.delete(path);
    }
    this.updateFiles();
  }

  addNewFile() {
    this.askName(undefined, "Create")
      .pipe(filter(name => this.isUnused(name)))
      .subscribe(name => {
        this.activeItemId = name;
        this.markDraft(FileDraft.create(name));
        this.pane.openDetail();
      });
  }

  /** Emits the path the user chose. */
  private askName(name: string | undefined, label: string): Observable<string> {
    return FileNameComponent.open(this.modalService, name, label).pipe(
      map(cleanPath),
      filter(chosen => chosen.length > 0)
    );
  }

  /** For a name that only a draft gets. Saving the draft checks the server. */
  private isUnused(path: string, files = this.files ?? []): boolean {
    const used = files.some(file => file.path === path);
    if (used) {
      this.show(`File "${path}" already exists.`, MessageType.ERROR);
    }
    return !used;
  }

  /**
   * Emits the path, after the user agreed to replace a file that has it already. Right before a write, because another
   * client can have added the file.
   */
  private confirmReplace(path: string, renamed?: WmFile): Observable<string> {
    return this.wiremockService.getAllFiles().pipe(
      switchMap(list => {
        const others = list.files.filter(file => file.path !== renamed?.path);
        const existing = findFile(others, path);
        return existing
          ? ConfirmDialogComponent.open(this.modalService, {
              title: "Replace file",
              message: `File "${existing.path}" already exists. Replace it?`,
              confirmLabel: "Replace",
            }).pipe(map(() => path))
          : of(path);
      })
    );
  }

  save() {
    const draft = this.draft;
    if (!draft?.dirty || this.creating.has(draft)) {
      return;
    }
    const { name, text, isNew } = draft;
    const write = () => this.wiremockService.uploadFileByData(text, name);
    const creates = this.isOnlyDraft(new WmFile(name).path);
    if (creates) {
      this.creating.add(draft);
    }
    const saved$ = creates ? this.confirmReplace(name).pipe(switchMap(write)) : write();
    saved$.pipe(finalize(() => this.creating.delete(draft))).subscribe({
      next: () => {
        draft.savedAs(text);
        if (creates) {
          // known before the list comes, so the next save does not ask about this file
          this.serverFiles = [...this.serverFiles.filter(file => file.path !== name), new WmFile(name)];
        }
        // the list still has the file as draft until it comes from the server
        if (!draft.dirty) {
          this.drafts.delete(new WmFile(name).path);
        }
        this.show(`File "${name}" ${isNew ? "created" : "updated"}.`);
        this.reloadAndSelect(isNew && this.draft === draft ? name : undefined);
      },
      error: err =>
        this.show(`File ${isNew ? "creation" : "update"} failed.\n${err.message || err}`, MessageType.ERROR),
    });
  }

  discard() {
    const draft = this.draft;
    if (!draft) {
      return;
    }
    if (draft.isNew) {
      this.drafts.delete(new WmFile(draft.name).path);
      this.updateFiles();
      this.pane.closeDetail();
    } else {
      draft.discard();
      this.markDraft(draft);
    }
  }

  uploadFile(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      return;
    }
    this.askName(file.name, "Upload")
      .pipe(
        filter(name => this.isUnused(name, this.onlyDrafts())),
        switchMap(name => this.confirmReplace(name)),
        switchMap(name => this.wiremockService.uploadFile(file, name).pipe(map(() => name)))
      )
      .subscribe({
        next: name => {
          this.show(`File "${name}" uploaded.`);
          this.reloadAndSelect(name);
        },
        error: err => this.show(`File upload failed.\n${err.message || err}`, MessageType.ERROR),
      });
    // otherwise the same file can not be chosen again
    input.value = "";
  }

  renameFile(file: WmFile) {
    const onlyDraft = this.isOnlyDraft(file.path);
    this.askName(file.path, "Rename")
      .pipe(
        filter(name => name !== file.path),
        filter(name => this.isUnused(name, onlyDraft ? this.files : this.onlyDrafts())),
        switchMap(name =>
          onlyDraft ? of(name) : this.confirmReplace(name, file).pipe(switchMap(() => this.moveFile(file, name)))
        )
      )
      .subscribe({
        next: name => {
          const draft = this.drafts.get(file.path);
          if (draft) {
            this.drafts.delete(file.path);
            draft.name = name;
            this.drafts.set(new WmFile(name).path, draft);
            this.activeItemId = new WmFile(name).path;
            this.updateFiles();
          }
          this.show(`File "${file.path}" renamed.`);
          this.reloadAndSelect(name);
        },
        error: err => {
          this.show(`Rename failed.\n${err.message || err}`, MessageType.ERROR);
          this.loadFiles();
        },
      });
  }

  /** The text is only here. The server can have another file with this name in the meantime. */
  private isOnlyDraft(path: string): boolean {
    const draft = this.drafts.get(path);
    return !!draft && (draft.isNew || !this.serverFiles.some(file => file.path === path));
  }

  private onlyDrafts(): WmFile[] {
    return (this.files ?? []).filter(file => this.isOnlyDraft(file.path));
  }

  /** Emits the name the server gave the copy. The bytes are copied, so binary files stay intact. */
  private moveFile(file: WmFile, name: string): Observable<string> {
    return this.wiremockService.getFileData(file.name).pipe(
      switchMap(data => this.wiremockService.uploadFileByData(data, name)),
      switchMap(() => this.wiremockService.getAllFiles()),
      switchMap(list => {
        // On a file system that ignores case the "copy" can be the file itself
        const copy = findFile(
          list.files.filter(other => other.name !== file.name),
          name
        );
        if (!copy) {
          return throwError(() => new Error("The server does not list the new name"));
        }
        // Without its old name the file is gone or is the copy, which must stay
        if (!list.files.some(other => other.name === file.name)) {
          return of(copy.name);
        }
        return concat(this.wiremockService.deleteFile(file.name).pipe(ignoreElements()), of(copy.name));
      })
    );
  }

  downloadFile(file: WmFile) {
    this.wiremockService.downloadFile(file.name).subscribe({
      error: err => this.show(`Download failed.\n${err.message}`, MessageType.ERROR),
    });
  }

  deleteFile(file: WmFile) {
    ConfirmDialogComponent.open(this.modalService, {
      title: "Delete file",
      message: `Delete file "${file.path}"? This cannot be undone.`,
    })
      .pipe(switchMap(() => this.wiremockService.deleteFile(file.name)))
      .subscribe({
        next: () => {
          this.show(`File "${file.path}" deleted.`);
          this.drafts.delete(file.path);
          this.pane.closeDetail();
          this.loadFiles();
        },
        error: err => this.show(`File deletion failed.\n${err.message || err}`, MessageType.ERROR),
      });
  }

  copyBodyFileName(file: WmFile) {
    // "/" works in a mapping on every system
    if (UtilService.copyToClipboard(`"bodyFileName": ${JSON.stringify(file.path)}`)) {
      this.show("bodyFileName copied to clipboard");
    } else {
      this.show("Was not able to copy. Details in log", MessageType.ERROR);
    }
  }

  /** Guard of the route. */
  canLeave(): boolean | Observable<boolean> {
    if (this.drafts.size === 0) {
      return true;
    }
    return ConfirmDialogComponent.open(this.modalService, {
      title: "Unsaved changes",
      message: [...this.drafts.keys()].join(", "),
      confirmLabel: "Discard",
    }).pipe(
      map(() => true),
      defaultIfEmpty(false)
    );
  }

  protected onBeforeUnload(event: BeforeUnloadEvent) {
    if (this.drafts.size > 0) {
      event.preventDefault();
    }
  }

  private reloadAndSelect(name?: string) {
    this.wanted = name;
    this.loadFiles();
  }

  private show(text: string, type = MessageType.INFO) {
    this.messageService.setMessage(new Message(text, type));
  }

  private showError(err: unknown): Observable<never> {
    UtilService.showErrorMessage(this.messageService, err);
    return EMPTY;
  }

  ngOnDestroy(): void {
    this.ngUnsubscribe.next();
    this.ngUnsubscribe.complete();
  }
}
