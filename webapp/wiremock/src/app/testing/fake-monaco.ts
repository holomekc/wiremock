import { MonacoApi } from "../services/monaco/monaco-api";

/**
 * Minimal stand-in for the Monaco API, enough for CodeEditorComponent and the Monaco services.
 * Unit tests never load the real editor (the Karma builder cannot bundle Monaco's ESM CSS imports).
 */
export class FakeModel {
  disposed = false;

  constructor(
    public value: string,
    public languageId: string,
    public uri?: string
  ) {}

  getValue(): string {
    return this.value;
  }

  dispose(): void {
    this.disposed = true;
  }
}

export class FakeEditor {
  disposed = false;
  layoutCalls = 0;
  private listeners: (() => void)[] = [];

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
    this.model.value = value;
    this.listeners.forEach(listener => listener());
  }

  /** Simulates the user typing into the editor. */
  type(value: string): void {
    this.setValue(value);
  }

  updateOptions(options: Record<string, unknown>): void {
    this.options = { ...this.options, ...options };
  }

  onDidChangeModelContent(listener: () => void) {
    this.listeners.push(listener);
    return { dispose: () => (this.listeners = this.listeners.filter(l => l !== listener)) };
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
