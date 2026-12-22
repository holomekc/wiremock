import type { editor, IPosition } from "monaco-editor/editor";

const BOM = "\uFEFF";
const LINE_END = /\r\n|\r|\n/g;

/** A text and how the editor shows it: without a byte order mark and with one kind of line end. */
export interface ShownText {
  text: string;
  shown: string;
}

const offsetOf = (text: string, { lineNumber, column }: IPosition): number => {
  let start = text.startsWith(BOM) ? BOM.length : 0;
  const ends = text.matchAll(LINE_END);
  for (let line = 1; line < lineNumber; line++) {
    const end = ends.next().value;
    if (!end) {
      return text.length;
    }
    start = end.index + end[0].length;
  }
  return start + column - 1;
};

const sameLines = (text: string): string => text.replace(/^\uFEFF/, "").replace(LINE_END, "\n");

/** The text after an edit that led to `shown`. What the user did not touch stays as it was. */
export const applyEdit = (before: ShownText, shown: string, changes: readonly editor.IModelContentChange[]): string => {
  if (before.text === before.shown) {
    return shown;
  }
  // Monaco orders the changes from the end to the start, so the earlier positions stay right
  const text = changes.reduce((current, { range, text }) => {
    const start = offsetOf(current, { lineNumber: range.startLineNumber, column: range.startColumn });
    const end = offsetOf(current, { lineNumber: range.endLineNumber, column: range.endColumn });
    return current.substring(0, start) + text + current.substring(end);
  }, before.text);
  // a \r and a \n that meet are one line end now, then the lines of the editor count
  return sameLines(text) === sameLines(shown) ? text : (text.startsWith(BOM) ? BOM : "") + shown;
};
