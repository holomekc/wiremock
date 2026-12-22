import {
  AfterViewInit,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  inject,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  SimpleChanges,
  ViewChild,
} from "@angular/core";
import type { editor } from "monaco-editor/editor";
import { Subject } from "rxjs";
import { takeUntil } from "rxjs/operators";
import { UtilService } from "../../services/util.service";
import { ThemeService } from "../../services/theme.service";
import { MonacoLoaderService, MONACO_THEMES } from "../../services/monaco/monaco-loader.service";
import { STUB_MAPPING_FILE_MATCH, StubMappingSchemaService } from "../../services/monaco/stub-mapping-schema.service";
import { MonacoApi } from "../../services/monaco/monaco-api";
import { CodeEditorOptions, editorOptions, toMonacoLanguage, toMonacoOptions } from "./code-editor-options";
import { applyEdit, ShownText } from "./exact-text";

/** JSON schema the editor content follows. Only for editors that show a stub mapping, never for bodies. */
export type CodeEditorSchema = "stub-mapping";

let editorCount = 0;

@Component({
  selector: "wm-code-editor",
  templateUrl: "./code-editor.component.html",
  styleUrls: ["./code-editor.component.scss"],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false,
})
export class CodeEditorComponent implements OnInit, OnChanges, AfterViewInit, OnDestroy {
  public static DEFAULT_OPTIONS: CodeEditorOptions = editorOptions(false);

  @ViewChild("editorCanvas")
  editorCanvas!: ElementRef<HTMLElement>;

  private readonly zone = inject(NgZone);
  private readonly themeService = inject(ThemeService);
  private readonly monacoLoader = inject(MonacoLoaderService);
  private readonly stubMappingSchema = inject(StubMappingSchemaService);

  private api?: MonacoApi;
  private editor?: editor.IStandaloneCodeEditor;
  private model?: editor.ITextModel;
  private destroyed = false;
  /** What was set, and what it became by the edits of the user. */
  private initial: ShownText = { text: "", shown: "" };
  private current = this.initial;

  private ngUnsubscribe: Subject<boolean> = new Subject();

  _code!: string;

  /** Shows the text as it is. Set it without a binding, it must be there before the code. */
  @Input({ transform: booleanAttribute })
  raw = false;

  @Input()
  set code(value: any | undefined) {
    if (this._code !== value) {
      this._code = this.raw ? (value ?? "") : UtilService.prettify(value);
      this.setEditorValue();
    }
  }

  @Input()
  language!: string;

  @Input()
  options: CodeEditorOptions = CodeEditorComponent.DEFAULT_OPTIONS;

  @Input()
  schema?: CodeEditorSchema;

  @Output()
  valueChange = new EventEmitter<string>();

  ngOnInit() {
    this.themeService.changes$.pipe(takeUntil(this.ngUnsubscribe)).subscribe(() => this.setTheme());
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.editor || !this.api || !this.model) {
      return;
    }
    if (changes["options"]) {
      this.zone.runOutsideAngular(() => this.editor?.updateOptions(toMonacoOptions(this.options)));
    }
    if (changes["language"]) {
      this.api.monaco.editor.setModelLanguage(this.model, toMonacoLanguage(this.language));
    }
  }

  ngAfterViewInit(): void {
    this.monacoLoader.load().then(api => {
      if (!this.destroyed) {
        this.zone.runOutsideAngular(() => this.createEditor(api));
      }
    });
  }

  private createEditor(api: MonacoApi) {
    const monaco = api.monaco;
    this.api = api;
    this.model = monaco.editor.createModel(
      UtilService.isDefined(this._code) ? this._code : "",
      toMonacoLanguage(this.language),
      this.schema === "stub-mapping"
        ? monaco.Uri.parse(`inmemory://wiremock/editor-${++editorCount}${STUB_MAPPING_FILE_MATCH.replace("*", "")}`)
        : undefined
    );
    this.editor = monaco.editor.create(this.editorCanvas.nativeElement, {
      ...toMonacoOptions(this.options),
      model: this.model,
    });
    this.setTheme();
    this.keepShown();

    this.editor.onDidChangeModelContent(event => {
      // only an edit of the user counts, not a text that is set
      if (!event.isFlush && !event.isEolChange) {
        this.zone.run(() => this.edited(event.changes));
      }
    });

    if (this.schema === "stub-mapping") {
      this.stubMappingSchema.register(api.json);
    }
  }

  private edited(changes: readonly editor.IModelContentChange[]) {
    const shown = this.editor?.getValue() ?? "";
    const text = shown === this.initial.shown ? this.initial.text : applyEdit(this.current, shown, changes);
    this.current = { text, shown };
    this._code = text;
    this.valueChange.emit(text);
  }

  private setEditorValue() {
    const editor = this.editor;
    if (!editor || !UtilService.isDefined(this._code)) {
      return;
    }
    const shown = editor.getValue();
    if (this._code === this.current.text && shown === this.current.shown) {
      return;
    }
    this.zone.runOutsideAngular(() => {
      if (shown !== this._code) {
        editor.setValue(this._code);
      }
      this.keepShown();
    });
  }

  private keepShown() {
    const text = this._code ?? "";
    if (this.api && !/[\r\n]/.test(text)) {
      // new lines would get the line end of the operating system
      this.model?.setEOL(this.api.monaco.editor.EndOfLineSequence.LF);
    }
    this.initial = this.current = { text, shown: this.editor?.getValue() ?? "" };
  }

  getCode(): string | undefined {
    return this._code;
  }

  refresh(): void {
    this.setEditorValue();
    this.resize();
  }

  resize(): void {
    this.editor?.layout();
  }

  setTheme() {
    if (this.api) {
      const dark = this.themeService.getPreferredResolvedTheme() === "dark";
      this.api.monaco.editor.setTheme(dark ? MONACO_THEMES.dark : MONACO_THEMES.light);
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.ngUnsubscribe.next(true);
    this.ngUnsubscribe.complete();
    this.editor?.dispose();
    this.model?.dispose();
  }
}
