import type { editor } from "monaco-editor/editor";
import { MonacoApi } from "../services/monaco/monaco-api";

/**
 * Minimal stand-in for the Monaco API, enough for CodeEditorComponent and the Monaco services.
 * Unit tests never load the real editor (the Karma builder cannot bundle Monaco's ESM CSS imports).
 */
export class FakeModel {
  disposed = false;
  value = "";
  private eol = "\r\n";
  private listeners: ((event: Partial<editor.IModelContentChangedEvent>) => void)[] = [];

  constructor(
    value: string,
    public languageId: string,
    public uri?: string
  ) {
    this.setValue(value);
  }

  getValue(): string {
    return this.value;
  }

  /** Like Monaco: drops a byte order mark and only knows one kind of line end, on Windows \r\n if there is none. */
  setValue(value: string): void {
    const ends = value.match(/\r\n|\r|\n/g) ?? [];
    const withCr = ends.filter(end => end !== "\n").length;
    this.eol = ends.length === 0 || withCr > ends.length / 2 ? "\r\n" : "\n";
    this.value = this.normalize(value.replace(/^\uFEFF/, ""));
    this.emit({ isFlush: true, changes: [] });
  }

  /** Replaces the text between two offsets, as an edit of the user. */
  edit(start: number, end: number, text: string): void {
    const position = (offset: number) => {
      const lines = this.value.substring(0, offset).split(this.eol);
      return { line: lines.length, column: lines[lines.length - 1].length + 1 };
    };
    const [from, to] = [position(start), position(end)];
    const range = {
      startLineNumber: from.line,
      startColumn: from.column,
      endLineNumber: to.line,
      endColumn: to.column,
    };
    const change = { range, rangeOffset: start, rangeLength: end - start, text: this.normalize(text) };
    this.value = this.value.substring(0, start) + change.text + this.value.substring(end);
    this.emit({ changes: [change] });
  }

  setEOL(sequence: editor.EndOfLineSequence): void {
    const eol = sequence === 0 ? "\n" : "\r\n";
    if (eol !== this.eol) {
      this.eol = eol;
      this.value = this.normalize(this.value);
      this.emit({ isEolChange: true, changes: [] });
    }
  }

  onDidChangeContent(listener: (event: any) => void) {
    this.listeners.push(listener);
    return { dispose: () => (this.listeners = this.listeners.filter(l => l !== listener)) };
  }

  dispose(): void {
    this.disposed = true;
  }

  private normalize(text: string): string {
    return text.replace(/\r\n|\r|\n/g, this.eol);
  }

  private emit(event: Partial<editor.IModelContentChangedEvent>): void {
    this.listeners.forEach(listener => listener(event));
  }
}

export class FakeEditor {
  disposed = false;
  layoutCalls = 0;

  constructor(
    public element: HTMLElement,
    public options: Record<string, unknown>,
    public model: FakeModel
  ) {}

  getModel(): FakeModel {
    return this.model;
  }

  getValue(): string {
    return this.model.value;
  }

  setValue(value: string): void {
    this.model.setValue(value);
  }

  /** Simulates the user replacing the whole text. */
  type(value: string): void {
    this.model.edit(0, this.model.value.length, value);
  }

  updateOptions(options: Record<string, unknown>): void {
    this.options = { ...this.options, ...options };
  }

  onDidChangeModelContent(listener: (event: any) => void) {
    return this.model.onDidChangeContent(listener);
  }

  layout(): void {
    this.layoutCalls++;
  }

  dispose(): void {
    this.disposed = true;
  }
}

export class FakeJsonDefaults {
  diagnosticsOptions: Record<string, unknown> = { validate: true, schemas: [] };
  setCalls = 0;

  setDiagnosticsOptions(options: Record<string, unknown>): void {
    this.setCalls++;
    this.diagnosticsOptions = options;
  }
}

export class FakeMonaco {
  editors: FakeEditor[] = [];
  themes: string[] = [];
  definedThemes: Record<string, unknown> = {};
  readonly jsonDefaults = new FakeJsonDefaults();

  readonly api = {
    monaco: {
      editor: {
        create: (element: HTMLElement, options: Record<string, unknown>) => {
          const editor = new FakeEditor(element, options, options["model"] as FakeModel);
          this.editors.push(editor);
          return editor;
        },
        createModel: (value: string, languageId: string, uri?: { toString(): string }) =>
          new FakeModel(value, languageId, uri?.toString()),
        setModelLanguage: (model: FakeModel, languageId: string) => (model.languageId = languageId),
        setTheme: (theme: string) => this.themes.push(theme),
        EndOfLineSequence: { LF: 0, CRLF: 1 },
        defineTheme: (name: string, data: unknown) => (this.definedThemes[name] = data),
      },
      Uri: {
        parse: (value: string) => ({ toString: () => value }),
      },
    },
    json: {
      jsonDefaults: this.jsonDefaults,
    },
  };

  get monacoApi(): MonacoApi {
    return this.api as unknown as MonacoApi;
  }

  get editor(): FakeEditor {
    return this.editors[this.editors.length - 1];
  }
}
