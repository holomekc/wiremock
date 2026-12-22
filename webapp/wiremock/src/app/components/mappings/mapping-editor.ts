import { jsonEquals, put, StubJson } from "../../model/stub-form/json-tree";
import { StubDraft } from "../../model/stub-form/stub-draft";
import { getOption } from "../../model/stub-form/stub-options";
import { MappingForm } from "./mapping-form";

export type EditorView = "Form" | "JSON";

/** One mapping in editing: a draft that is shown as form or as JSON. */
export class MappingEditor {
  readonly draft: StubDraft;
  readonly form: MappingForm;

  /** The JSON exactly as typed. */
  json: string;
  private jsonError?: string;

  private savedProxyOn: boolean;

  /**
   * @param source the mapping as the server has it, or what a new one starts with
   * @param saved what a new mapping is compared with, {} makes a copy dirty from the start
   */
  constructor(
    public source: StubJson,
    public proxyOn = true,
    saved: StubJson = source,
    public view: EditorView = "Form"
  ) {
    this.draft = new StubDraft(source, saved);
    this.form = new MappingForm(this.draft.stub);
    this.json = this.draft.text;
    this.savedProxyOn = proxyOn;
  }

  /** Undefined for a mapping the server does not know yet. */
  get id(): string | undefined {
    return this.source["id"] ?? this.source["uuid"];
  }

  get error(): string | undefined {
    return this.jsonError ?? this.form.error;
  }

  get jsonInvalid(): boolean {
    return !!this.jsonError;
  }

  get contentDirty(): boolean {
    return this.draft.dirty || !!this.jsonError || this.form.hasPendingText;
  }

  get dirty(): boolean {
    return this.contentDirty || (this.hasProxy && this.proxyOn !== this.savedProxyOn);
  }

  get hasProxy(): boolean {
    return getOption(this.draft.stub, "proxyBaseUrl") !== undefined;
  }

  /** Stays in the current view while that has text the other one cannot show. */
  setView(view: EditorView): void {
    if (view === this.view || this.jsonError || this.form.hasPendingText) {
      return;
    }
    this.view = view;
    this.json = this.draft.text;
    this.form.load(this.draft.stub);
  }

  setJson(text: string): void {
    // the code editor also reports what was set from here
    if (text === this.json) {
      return;
    }
    this.json = text;
    this.jsonError = this.draft.setText(text) && "Invalid JSON";
    if (!this.jsonError) {
      this.form.load(this.draft.stub);
    }
  }

  /** Name, method and URL can be edited above the JSON as well. */
  headChanged(): void {
    if (this.view === "JSON" && !this.jsonError) {
      this.json = this.draft.text;
    }
  }

  discard(): void {
    this.draft.discard();
    this.proxyOn = this.savedProxyOn;
    this.show();
  }

  /** The list has a switch for the proxy as well. */
  proxySwitched(proxyOn: boolean): void {
    if (this.proxyOn === this.savedProxyOn) {
      this.proxyOn = proxyOn;
    }
    this.savedProxyOn = proxyOn;
  }

  isSaved(source: StubJson, proxyOn: boolean): boolean {
    return this.savedProxyOn === proxyOn && jsonEquals(this.source, source);
  }

  /** The server took over the text that was sent. Anything typed since then stays unsaved. */
  saved(source: StubJson, proxyOn: boolean, sent: string): void {
    this.source = source;
    this.savedProxyOn = proxyOn;
    this.draft.markSaved(source);
    if (!this.dirty) {
      return;
    }
    if (this.draft.text === sent && !this.error && this.proxyOn === proxyOn) {
      this.draft.discard();
      this.show();
      return;
    }
    ["id", "uuid"].filter(key => source[key]).forEach(key => put(this.draft.stub, key, source[key]));
  }

  private show(): void {
    this.jsonError = undefined;
    this.json = this.draft.text;
    this.form.load(this.draft.stub);
  }
}
