import type { editor } from "monaco-editor/editor";

/** Editor-agnostic options of <wm-code-editor>. */
export interface CodeEditorOptions {
  readOnly?: boolean;
  fontSize?: number;
  fontFamily?: string;
  wrap?: boolean;
  showLineNumbers?: boolean;
  minimap?: boolean;
}

export const EDITOR_FONT_FAMILY =
  'SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace';

export const editorOptions = (readOnly: boolean): CodeEditorOptions => ({
  readOnly,
  fontSize: 14,
  fontFamily: EDITOR_FONT_FAMILY,
  wrap: true,
  showLineNumbers: true,
});

/** Languages the GUI passes, as Monaco language ids. Everything else is shown as plain text. */
const LANGUAGES = new Set(["json", "xml", "html", "yaml", "ini", "handlebars"]);

export const toMonacoLanguage = (language: string | undefined): string =>
  language && LANGUAGES.has(language) ? language : "plaintext";

export const toMonacoOptions = (options: CodeEditorOptions): editor.IEditorOptions & editor.IGlobalEditorOptions => ({
  readOnly: options.readOnly ?? false,
  fontSize: options.fontSize,
  fontFamily: options.fontFamily,
  // Values below 8 are a multiple of the font size.
  lineHeight: 1.5,
  wordWrap: options.wrap ? "on" : "off",
  lineNumbers: options.showLineNumbers === false ? "off" : "on",
  minimap: { enabled: options.minimap ?? false },
  scrollBeyondLastLine: false,
  // The editors live in modals and clipped containers: render suggest/hover widgets fixed so they are not cut off.
  fixedOverflowWidgets: true,
  automaticLayout: true,
  tabSize: 2,
  // at its end the page scrolls on
  scrollbar: { alwaysConsumeMouseWheel: false },
});
