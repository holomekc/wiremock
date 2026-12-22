import { UtilService } from "../../services/util.service";

const sameLines = (text: string) => text.replace(/\r\n?/g, "\n");
const withoutSpace = (text: string) => text.replace(/\s/g, "");

/** Text of a file in the editor. */
export class FileDraft {
  /** Not a text, or one in another encoding. Saving it would break it. */
  readonly binary: boolean;

  private constructor(
    /** As the server knows it. */
    public name: string,
    public text: string,
    /** Text on the server as the editor shows it. Undefined for a new file. */
    private saved?: string
  ) {
    this.binary = text.includes("\0") || text.includes("\uFFFD");
  }

  static create(name: string): FileDraft {
    return new FileDraft(name, "");
  }

  static of(name: string, content: string): FileDraft {
    const text = readable(content);
    return new FileDraft(name, text, text);
  }

  get isNew(): boolean {
    return this.saved === undefined;
  }

  get dirty(): boolean {
    // the editor uses one kind of line break
    return this.saved === undefined || sameLines(this.text) !== sameLines(this.saved);
  }

  savedAs(text: string) {
    this.saved = text;
  }

  discard() {
    this.text = this.saved ?? "";
  }
}

/** A file in a single line gets line breaks, if that changes nothing but white space. Others stay as they are. */
const readable = (content: string): string => {
  if (/[\r\n]/.test(content.trim())) {
    return content;
  }
  const pretty = UtilService.prettify(content);
  return withoutSpace(pretty) === withoutSpace(content) ? pretty : content;
};
