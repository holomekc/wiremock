import { StubJson } from "../../model/stub-form/json-tree";
import {
  addRequestRow,
  getUrl,
  removeRequestRow,
  renameRequestRow,
  RequestRow,
  RequestRowKind,
  requestRows,
  setRequestOperator,
  setRequestValue,
  setUrlType,
  setUrlValue,
  UrlType,
} from "../../model/stub-form/request-form";
import {
  addHeader,
  addWebhook,
  BodyType,
  getBody,
  HeaderGroup,
  HeaderRow,
  headerRows,
  removeBody,
  removeHeader,
  removeWebhook,
  renameHeader,
  setBodyText,
  setBodyType,
  setHeaderValues,
  setWebhookUrl,
  webhooks,
} from "../../model/stub-form/response-form";
import { getOption, setOption, StubOptions } from "../../model/stub-form/stub-options";

export type RequestGroup = Exclude<RequestRowKind, "multipart">;
export type RowGroup = RequestGroup | HeaderGroup | "webhook";

type OptionOf<T> = { [K in keyof StubOptions]: StubOptions[K] extends T ? K : never }[keyof StubOptions];
export type TextOption = OptionOf<string>;
export type NumberOption = OptionOf<number>;

interface RowState {
  /** Stays the same as long as the row exists, so its fields keep the focus. */
  key: string;
  label: string;
  nameError?: string;
  valueError?: string;
}

export type RequestFormRow = RequestRow & RowState & { group: RequestGroup };
export type HeaderFormRow = HeaderRow & RowState;
export type WebhookFormRow = RowState & { value: string };

const REQUEST_GROUPS: readonly RequestGroup[] = ["header", "query", "cookie", "body"];

const LABELS: Record<RowGroup, string> = {
  header: "Header",
  query: "Query",
  cookie: "Cookie",
  body: "Body",
  headers: "Header",
  additionalProxyRequestHeaders: "Proxy header",
  webhook: "Webhook",
};

const NUMBER_LABELS: Record<NumberOption, string> = {
  status: "Status",
  priority: "Priority",
  fixedDelayMilliseconds: "Delay",
};

/** Options that are nothing without text. */
const NEEDS_TEXT: Partial<Record<TextOption, string>> = { scenarioName: "Scenario", bodyFileName: "Body file" };

const isHeaderGroup = (group: RowGroup): group is HeaderGroup =>
  group === "headers" || group === "additionalProxyRequestHeaders";

/**
 * What the form shows of a stub: its rows, and the text of the fields exactly as typed. Text that does not fit, e.g.
 * a name that is taken, stays here with an error and the stub keeps its last valid value.
 */
export class MappingForm {
  private rows!: Record<RowGroup, { key: string; index: number }[]>;
  private readonly typed = new Map<string, string>();
  private readonly errors = new Map<string, string>();

  constructor(private stub: StubJson) {
    this.load(stub);
  }

  /** Starts again with this stub. An equal one gives the same row keys. */
  load(stub: StubJson): void {
    this.stub = stub;
    this.typed.clear();
    this.errors.clear();
    const refs = (group: RowGroup, indexes: number[]) =>
      indexes.map((index, position) => ({ key: `${group}-${position}`, index }));
    const request = requestRows(stub);
    const indexes = (group: RequestGroup) => request.filter(row => row.kind === group).map(row => row.index);
    const headers = (group: HeaderGroup) => headerRows(stub, group).map(row => row.index);
    this.rows = {
      header: refs("header", indexes("header")),
      query: refs("query", indexes("query")),
      cookie: refs("cookie", indexes("cookie")),
      body: refs("body", indexes("body")),
      headers: refs("headers", headers("headers")),
      additionalProxyRequestHeaders: refs("additionalProxyRequestHeaders", headers("additionalProxyRequestHeaders")),
      webhook: refs(
        "webhook",
        webhooks(stub).map(row => row.index)
      ),
    };
  }

  /** Why the form cannot be saved. */
  get error(): string | undefined {
    for (const error of this.errors.values()) {
      return error;
    }
    const nameless = [
      ...this.requestRows().filter(row => row.group !== "body"),
      ...this.headerRows("headers"),
      ...this.headerRows("additionalProxyRequestHeaders"),
    ].find(row => row.name.trim() === "");
    if (nameless) {
      return `${nameless.label} without a name`;
    }
    const empty = (Object.keys(NEEDS_TEXT) as TextOption[]).find(key => getOption(this.stub, key)?.trim() === "");
    return empty && `${NEEDS_TEXT[empty]} without a name`;
  }

  /** There is text that is not in the stub. */
  get hasPendingText(): boolean {
    return this.errors.size > 0;
  }

  errorOf(field: string): string | undefined {
    return this.errors.get(field);
  }

  // ##### ROWS #####
  requestRows(): RequestFormRow[] {
    const all = requestRows(this.stub);
    return REQUEST_GROUPS.flatMap(group =>
      this.rows[group].flatMap(({ key, index }) => {
        const row = all.find(candidate => candidate.kind === group && candidate.index === index);
        return row
          ? [{ ...row, ...this.stateOf(group, key, row.name), group, value: this.valueOf(key, row.value) }]
          : [];
      })
    );
  }

  headerRows(group: HeaderGroup): HeaderFormRow[] {
    const all = headerRows(this.stub, group);
    return this.rows[group].flatMap(({ key, index }) => {
      const row = all[index];
      return row ? [{ ...row, ...this.stateOf(group, key, row.name) }] : [];
    });
  }

  webhookRows(): WebhookFormRow[] {
    const all = webhooks(this.stub);
    return this.rows.webhook.map(({ key, index }) => ({
      key,
      label: LABELS.webhook,
      value: all.find(row => row.index === index)?.url ?? "",
    }));
  }

  private stateOf(group: RowGroup, key: string, name: string): RowState & { name: string } {
    return {
      key,
      label: LABELS[group],
      name: this.typed.get(key + ".name") ?? name,
      nameError: this.errors.get(key + ".name"),
      valueError: this.errors.get(key + ".value"),
    };
  }

  private valueOf(key: string, value: string): string {
    return this.typed.get(key + ".value") ?? value;
  }

  /** Returns the key of the new row, or of the one that still has no name. */
  addRequest(group: RequestGroup): string | undefined {
    return this.added(group, addRequestRow(this.stub, group));
  }

  addHeader(group: HeaderGroup): string | undefined {
    return this.added(group, addHeader(this.stub, group));
  }

  addWebhook(): string | undefined {
    return this.added("webhook", addWebhook(this.stub, "https://"));
  }

  private added(group: RowGroup, index: number): string | undefined {
    const refs = this.rows[group];
    const existing = refs.find(ref => ref.index === index);
    if (index < 0 || existing) {
      return existing?.key;
    }
    const numbers = refs.map(ref => Number(ref.key.substring(group.length + 1)));
    const key = `${group}-${Math.max(-1, ...numbers) + 1}`;
    refs.push({ key, index });
    return key;
  }

  rename(group: RowGroup, key: string, name: string): void {
    this.typed.set(key + ".name", name);
    this.applyName(group, key);
    // the name of this row before may be what another one waits for
    this.rows[group].filter(ref => this.errors.has(ref.key + ".name")).forEach(ref => this.applyName(group, ref.key));
  }

  private applyName(group: RowGroup, key: string): void {
    const field = key + ".name";
    const name = this.typed.get(field);
    const refs = this.rows[group];
    const ref = refs.find(candidate => candidate.key === key);
    if (!ref || name === undefined || group === "webhook") {
      return;
    }
    const from = ref.index;
    const to = isHeaderGroup(group)
      ? renameHeader(this.stub, group, from, name)
      : renameRequestRow(this.stub, { kind: group, index: from }, name);
    if (to < 0) {
      this.errors.set(
        field,
        name === "" ? `${LABELS[group]} without a name` : `${LABELS[group]} exists twice: ${name}`
      );
      return;
    }
    this.errors.delete(field);
    // numeric names come first in an object, so the others move
    refs.forEach(other => {
      if (other.index > from && other.index <= to) {
        other.index--;
      } else if (other.index < from && other.index >= to) {
        other.index++;
      }
    });
    ref.index = to;
  }

  remove(group: RowGroup, key: string): void {
    const ref = this.rows[group].find(candidate => candidate.key === key);
    if (!ref) {
      return;
    }
    if (group === "webhook") {
      removeWebhook(this.stub, ref.index);
    } else if (isHeaderGroup(group)) {
      removeHeader(this.stub, group, ref.index);
    } else {
      removeRequestRow(this.stub, { kind: group, index: ref.index });
    }
    this.rows[group] = this.rows[group].filter(other => other !== ref);
    this.rows[group].filter(other => other.index > ref.index).forEach(other => other.index--);
    this.forget(key + ".name", key + ".value");
    this.rows[group].filter(other => this.errors.has(other.key + ".name")).forEach(o => this.applyName(group, o.key));
  }

  setOperator(group: RequestGroup, key: string, operator: string): void {
    const field = key + ".value";
    const pending = this.errors.has(field) ? this.typed.get(field) : undefined;
    setRequestOperator(this.stub, { kind: group, index: this.indexOf(group, key) }, operator);
    this.forget(field);
    if (pending !== undefined) {
      this.setRequestValue(group, key, pending);
    }
  }

  setRequestValue(group: RequestGroup, key: string, value: string): void {
    const valid = setRequestValue(this.stub, { kind: group, index: this.indexOf(group, key) }, value);
    this.keep(key + ".value", value, valid ? undefined : `${LABELS[group]}: invalid JSON`);
  }

  setHeaderValue(group: HeaderGroup, key: string, position: number, value: string): void {
    const index = this.indexOf(group, key);
    const values = headerRows(this.stub, group)[index]?.values ?? [];
    setHeaderValues(
      this.stub,
      group,
      index,
      values.map((current, i) => (i === position ? value : current))
    );
  }

  setWebhookUrl(key: string, url: string): void {
    setWebhookUrl(this.stub, this.indexOf("webhook", key), url);
  }

  private indexOf(group: RowGroup, key: string): number {
    return this.rows[group].find(ref => ref.key === key)?.index ?? -1;
  }

  // ##### OPTIONS #####
  has(option: keyof StubOptions): boolean {
    return getOption(this.stub, option) !== undefined;
  }

  text(option: TextOption | NumberOption): string {
    return this.typed.get(option) ?? String(getOption(this.stub, option) ?? "");
  }

  setText(option: TextOption, text: string): void {
    this.keep(option, text, setOption(this.stub, option, text) ? undefined : `${option}: only possible as JSON`);
  }

  setNumber(option: NumberOption, text: string): void {
    const blank = text.trim() === "";
    const valid = blank
      ? option === "status" && setOption(this.stub, option, undefined)
      : setOption(this.stub, option, Number(text));
    this.keep(option, text, valid ? undefined : `${NUMBER_LABELS[option]}: not a number`);
  }

  removeOption(option: keyof StubOptions): void {
    setOption(this.stub, option, undefined);
    this.forget(option);
    if (option === "scenarioName") {
      this.forget("requiredScenarioState", "newScenarioState");
    }
  }

  // ##### URL #####
  url(): string {
    return this.typed.get("url") ?? getUrl(this.stub).value;
  }

  urlType(): UrlType | undefined {
    return (this.typed.get("urlType") as UrlType | undefined) ?? getUrl(this.stub).type;
  }

  setUrl(url: string): void {
    setUrlValue(this.stub, url);
    this.typed.set("url", url);
  }

  setUrlType(type: UrlType | undefined): void {
    if (setUrlType(this.stub, type)) {
      this.forget("urlType", "url");
    } else {
      this.keep("urlType", type!, `URL: ${type} is already set`);
    }
  }

  // ##### BODY #####
  body(): { type: BodyType; text: string } | undefined {
    const body = getBody(this.stub);
    return (
      body && {
        type: (this.typed.get("bodyType") as BodyType | undefined) ?? body.type,
        text: this.typed.get("body") ?? body.text,
      }
    );
  }

  addBody(): void {
    setBodyType(this.stub, "body");
  }

  setBodyText(text: string): void {
    const waiting = this.typed.get("bodyType") as BodyType | undefined;
    const valid = setBodyText(this.stub, text) && (!waiting || setBodyType(this.stub, waiting));
    this.keep("body", text, valid ? undefined : "Body: invalid JSON");
    if (valid) {
      this.typed.delete("bodyType");
    }
  }

  setBodyType(type: BodyType): void {
    const text = this.typed.get("body");
    if (this.errors.has("body") && text !== undefined) {
      // the stub still has the last valid body
      setBodyType(this.stub, "body");
      setBodyText(this.stub, text);
    }
    if (setBodyType(this.stub, type)) {
      this.forget("body", "bodyType");
    } else {
      this.typed.set("bodyType", type);
      this.keep("body", this.body()!.text, "Body: invalid JSON");
    }
  }

  removeBody(): void {
    removeBody(this.stub);
    this.forget("body", "bodyType");
  }

  private keep(field: string, text: string, error?: string): void {
    this.typed.set(field, text);
    if (error) {
      this.errors.set(field, error);
    } else {
      this.errors.delete(field);
    }
  }

  private forget(...fields: string[]): void {
    fields.forEach(field => {
      this.typed.delete(field);
      this.errors.delete(field);
    });
  }
}
