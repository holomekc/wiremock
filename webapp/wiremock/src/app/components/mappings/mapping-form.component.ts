import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  Input,
  OnChanges,
} from "@angular/core";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { Observable } from "rxjs";
import { map, switchMap } from "rxjs/operators";
import { ConfirmDialogComponent } from "../../dialogs/confirm-dialog/confirm-dialog.component";
import { FileNameComponent } from "../../dialogs/file-name/file-name.component";
import { OtherFields, otherFields } from "../../model/stub-form/other-fields";
import { hasValue, REQUEST_OPERATORS } from "../../model/stub-form/request-form";
import { BODY_TYPES, HeaderGroup, isTemplating, setTemplating } from "../../model/stub-form/response-form";
import { getOption, setOption, StubOptions } from "../../model/stub-form/stub-options";
import { UtilService } from "../../services/util.service";
import { WiremockService } from "../../services/wiremock.service";
import { CodeEditorOptions } from "../code-editor/code-editor-options";
import { Message, MessageService, MessageType } from "../message/message.service";
import { MappingEditor } from "./mapping-editor";
import { MappingForm, NumberOption, RequestFormRow, RequestGroup, RowGroup, TextOption } from "./mapping-form";

type Section = "request" | "response" | "settings";

/** What an option starts with when it is added. */
const START: Partial<Record<keyof StubOptions, string | number>> = {
  bodyFileName: "",
  fixedDelayMilliseconds: 1000,
  proxyBaseUrl: "https://",
  proxyUrlPrefixToRemove: "/",
  priority: 5,
  scenarioName: "",
  comment: "",
};

const TEMPLATE_HELPERS = [
  { name: "jsonPath", text: "{{jsonPath request.body '$.'}}" },
  { name: "xPath", text: "{{xPath request.body '/'}}" },
  { name: "soapXPath", text: "{{soapXPath request.body '/'}}" },
];

const BODY_LINE_HEIGHT = 21;
const BODY_LINES = { min: 3, max: 24 };
/** About as many characters fit in a line. */
const BODY_COLUMNS = 90;

/** The draft as rows below the bands Request, Response and Settings. Every row is edited in place. */
@Component({
  selector: "wm-mapping-form",
  templateUrl: "./mapping-form.component.html",
  styleUrls: ["./mapping-form.component.scss"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class MappingFormComponent implements OnChanges {
  @Input({ required: true }) editor!: MappingEditor;
  @Input() readOnly = false;
  /** False when the server does not know the switch. */
  @Input() canSwitchProxy = false;

  private readonly wiremockService = inject(WiremockService);
  private readonly messageService = inject(MessageService);
  private readonly modalService = inject(NgbModal);
  private readonly injector = inject(Injector);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly hasValue = hasValue;
  protected readonly bodyTypes = BODY_TYPES;
  protected readonly bodyLabels = { body: "Text", jsonBody: "JSON", base64Body: "Base64" };
  protected readonly templateHelpers = TEMPLATE_HELPERS;
  protected bodyOptions: CodeEditorOptions = {};

  ngOnChanges(): void {
    this.bodyOptions = {
      ...(this.readOnly ? UtilService.editorReadOnlyOptions() : UtilService.editorWriteOptions()),
      showLineNumbers: false,
    };
  }

  protected get form(): MappingForm {
    return this.editor.form;
  }

  /** The proxied service answers, so the own response has no effect. */
  protected get proxied(): boolean {
    return this.form.has("proxyBaseUrl") && this.editor.proxyOn;
  }

  protected get other(): OtherFields {
    return otherFields(this.editor.draft.stub);
  }

  protected operatorsOf(row: RequestFormRow): readonly string[] {
    const operators = REQUEST_OPERATORS[row.group];
    return operators.includes(row.operator) ? operators : [row.operator, ...operators];
  }

  /** The name field is as wide as its name. */
  protected chars = (text: string, min = 14): number => Math.max(min, text.length + 2);

  protected openJson(): void {
    this.editor.setView("JSON");
  }

  // ##### ROWS #####
  protected addRequest(group: RequestGroup): void {
    this.focusRow(this.form.addRequest(group));
  }

  protected addHeader(group: HeaderGroup): void {
    this.focusRow(this.form.addHeader(group));
  }

  protected addWebhook(): void {
    this.focusRow(this.form.addWebhook());
  }

  protected removeRow(section: Section, group: RowGroup, key: string): void {
    this.keepFocus(section, key, () => this.form.remove(group, key));
  }

  // ##### OPTIONS #####
  protected add(option: TextOption | NumberOption): void {
    const start = START[option];
    if (typeof start === "number") {
      this.form.setNumber(option as NumberOption, String(start));
    } else {
      this.form.setText(option as TextOption, start ?? "");
    }
    this.focusRow(option);
  }

  protected removeOption(section: Section, option: keyof StubOptions): void {
    this.keepFocus(section, option, () => this.form.removeOption(option));
  }

  protected get persistent(): boolean {
    return getOption(this.editor.draft.stub, "persistent") === true;
  }

  protected set persistent(on: boolean) {
    setOption(this.editor.draft.stub, "persistent", on || undefined);
  }

  protected get templating(): boolean {
    return isTemplating(this.editor.draft.stub);
  }

  protected addTemplating(): void {
    setTemplating(this.editor.draft.stub, true);
    this.focusRow("templating");
  }

  protected removeTemplating(): void {
    this.keepFocus("response", "templating", () => setTemplating(this.editor.draft.stub, false));
  }

  protected addBody(): void {
    this.form.addBody();
    this.focusRow("body");
  }

  protected removeBody(): void {
    this.keepFocus("response", "body", () => this.form.removeBody());
  }

  protected bodyHeight(text: string): number {
    const lines = text.split("\n").reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / BODY_COLUMNS)), 0);
    return Math.min(BODY_LINES.max, Math.max(BODY_LINES.min, lines)) * BODY_LINE_HEIGHT;
  }

  protected copyHelper(name: string, text: string): void {
    const copied = UtilService.copyToClipboard(text);
    this.show(copied ? `${name} copied` : "Could not copy", copied ? MessageType.INFO : MessageType.ERROR);
  }

  // ##### BODY FILE #####
  protected downloadFile(): void {
    this.wiremockService.downloadFile(this.form.text("bodyFileName")).subscribe({
      error: err => this.show(`Download failed: ${err.message}`, MessageType.ERROR),
    });
  }

  protected uploadFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // allow to choose the same file again
    input.value = "";
    if (!file) {
      return;
    }
    const form = this.form;
    const upload$ = FileNameComponent.open(this.modalService, file.name).pipe(
      switchMap(fileName => this.wiremockService.uploadFile(file, fileName).pipe(map(() => fileName)))
    );
    this.run(upload$, "Upload failed", fileName => {
      form.setText("bodyFileName", fileName);
      return `File "${fileName}" uploaded`;
    });
  }

  protected deleteFile(): void {
    const form = this.form;
    const fileName = form.text("bodyFileName");
    const delete$ = ConfirmDialogComponent.open(this.modalService, {
      title: "Delete file",
      message: `Delete file "${fileName}"? This cannot be undone.`,
    }).pipe(switchMap(() => this.wiremockService.deleteFile(fileName)));
    this.run(delete$, "Delete failed", () => {
      form.removeOption("bodyFileName");
      return `File "${fileName}" deleted`;
    });
  }

  private run<T>(action$: Observable<T>, failed: string, done: (value: T) => string): void {
    action$.subscribe({
      next: value => this.show(done(value), MessageType.INFO),
      error: err => this.show(`${failed}: ${err.message || err}`, MessageType.ERROR),
    });
  }

  private show(text: string, type: MessageType): void {
    this.messageService.setMessage(new Message(text, type));
  }

  // ##### FOCUS #####
  private find<T extends HTMLElement>(selector: string): T | null {
    return this.element.nativeElement.querySelector<T>(selector);
  }

  private focusRow(row: string | undefined): void {
    afterNextRender(
      () => {
        const target = this.find(`[data-row="${row}"]`);
        const field = target?.querySelector<HTMLElement>("textarea, input:not([type=file]), select, button");
        field?.focus();
        if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
          // typing replaces what the row starts with
          field.select();
        }
        target?.scrollIntoView?.({ block: "nearest" });
      },
      { injector: this.injector }
    );
  }

  /** After removing a row the focus goes to the next one, otherwise it would be lost. */
  private keepFocus(section: Section, row: string, remove: () => void): void {
    const buttons = (): HTMLElement[] =>
      Array.from(this.element.nativeElement.querySelectorAll(`[data-section="${section}"] .wmRemove`));
    const position = buttons().findIndex(button => button.closest(`[data-row="${row}"]`));
    remove();
    afterNextRender(
      () => {
        const left = buttons();
        (left[Math.min(position, left.length - 1)] ?? this.find(`[data-add="${section}"]`))?.focus();
      },
      { injector: this.injector }
    );
  }
}
