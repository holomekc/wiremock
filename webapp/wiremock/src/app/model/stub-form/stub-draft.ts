import { parseJson } from "../json-number";
import { copy, isObject, jsonEquals, parse, StubJson, toText } from "./json-tree";

/** A stub in editing. The form functions change `stub` in place, the JSON view reads and writes `text`. */
export class StubDraft {
  /** Replaced by discard and setText, so read it again after those. */
  stub: StubJson;

  private saved: StubJson;

  /**
   * @param source stub, or its JSON. It is copied, never changed.
   * @param saved what discard goes back to when that is not the source, e.g. for a copy or a new stub
   */
  constructor(source: object | string, saved: object | string = source) {
    this.saved = typeof saved === "string" ? parseJson(saved) : copy(saved);
    this.stub = typeof source === "string" ? parseJson(source) : copy(source);
  }

  get text(): string {
    return toText(this.stub);
  }

  get dirty(): boolean {
    return !jsonEquals(this.stub, this.saved);
  }

  /** Takes over edited JSON. Returns the error and keeps the draft when it is not a JSON object. */
  setText(text: string): string | undefined {
    const result = parse(text);
    if ("error" in result) {
      return result.error;
    }
    if (!isObject(result.value)) {
      return "A stub mapping must be a JSON object";
    }
    if (JSON.stringify(result.value) !== JSON.stringify(this.stub)) {
      this.stub = result.value;
    }
    return undefined;
  }

  discard(): void {
    this.stub = copy(this.saved);
  }

  /** Makes the current draft, or what the server made of it, the saved state. The draft itself stays as it is. */
  markSaved(saved: object = this.stub): void {
    this.saved = copy(saved);
  }
}
