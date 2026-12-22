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

  private ngUnsubscribe: Subject<boolean> = new Subject();

  _code!: string;

  /** Shows the code exactly as given. The attribute has no binding, so it is set before the code. */
  @Input({ transform: booleanAttribute })
  raw = false;

  @Input()
  set code(value: any | undefined) {
    if (this._code !== value) {
      this._code = this.raw ? value : UtilService.prettify(value);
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

    this.editor.onDidChangeModelContent(() => {
      const value = this.editor?.getValue() ?? "";
      this.zone.run(() => {
        this._code = value;
        this.valueChange.emit(value);
      });
    });

    if (this.schema === "stub-mapping") {
      this.stubMappingSchema.register(api.json);
    }
  }

  private setEditorValue() {
    const editor = this.editor;
    if (editor && UtilService.isDefined(this._code) && editor.getValue() !== this._code) {
      this.zone.runOutsideAngular(() => editor.setValue(this._code));
    }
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
