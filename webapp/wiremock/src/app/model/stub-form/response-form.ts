import { MappingHelperService } from "../../components/mappings/mapping-helper.service";
import { JsonNumber } from "../json-number";
import { StubMapping } from "../wiremock/stub-mapping";
import {
  addNamed,
  ensure,
  isObject,
  JsonPath,
  namedEntries,
  parse,
  put,
  read,
  remove,
  removeItem,
  removeNamed,
  renameKey,
  renameNamed,
  StubJson,
  toText,
} from "./json-tree";

/** Headers of the response, or headers added to the request that goes to the proxied service. */
export type HeaderGroup = "headers" | "additionalProxyRequestHeaders";

export interface HeaderRow {
  /** Address of the row in its group. */
  index: number;
  name: string;
  values: string[];
  /** The form can only show the JSON of the value and remove it. */
  complex: boolean;
  /** JSON text of a complex value. */
  json?: string;
}

const headerPath = (group: HeaderGroup): JsonPath => ["response", group];

const isScalar = (value: unknown): boolean =>
  ["string", "number", "boolean"].includes(typeof value) || value instanceof JsonNumber;

const toHeaderRow = ([name, value]: [string, any], index: number): HeaderRow => {
  const values = Array.isArray(value) ? value : [value];
  return values.every(isScalar)
    ? { index, name, values: values.map(String), complex: false }
    : { index, name, values: [], complex: true, json: toText(value) };
};

export const headerRows = (stub: StubJson, group: HeaderGroup): HeaderRow[] =>
  namedEntries(stub, headerPath(group)).map(toHeaderRow);

/** Returns the index of the header, or -1 when the name is taken. A header without a name is reused. */
export const addHeader = (stub: StubJson, group: HeaderGroup, name = "", value = ""): number =>
  addNamed(stub, headerPath(group), name, value);

/** Returns the index of the header, which only changes for numeric names, or -1 when the name is taken. */
export const renameHeader = (stub: StubJson, group: HeaderGroup, index: number, name: string): number =>
  renameNamed(stub, headerPath(group), index, name);

/** One value stays a plain text unless it was a list. Returns false for a complex header or without values. */
export const setHeaderValues = (stub: StubJson, group: HeaderGroup, index: number, values: string[]): boolean => {
  const entry = namedEntries(stub, headerPath(group))[index];
  if (!entry || values.length === 0 || toHeaderRow(entry, index).complex) {
    return false;
  }
  const [name, current] = entry;
  const before = Array.isArray(current) ? current : [current];
  const after = values.map((value, i) => (String(before[i]) === value ? before[i] : value));
  put(read(stub, headerPath(group)), name, Array.isArray(current) || after.length > 1 ? after : after[0]);
  return true;
};

export const removeHeader = (stub: StubJson, group: HeaderGroup, index: number): void =>
  removeNamed(stub, headerPath(group), index);

/** In the order WireMock looks for them. */
export const BODY_TYPES = ["body", "jsonBody", "base64Body"] as const;

export type BodyType = (typeof BODY_TYPES)[number];

/** Undefined without a body in the stub. The text of a jsonBody is JSON, the one of a base64Body stays encoded. */
export const getBody = (stub: StubJson): { type: BodyType; text: string } | undefined => {
  for (const type of BODY_TYPES) {
    const value = read(stub, ["response", type]);
    if (type === "jsonBody" ? value !== undefined : typeof value === "string") {
      return { type, text: type === "jsonBody" ? toText(value) : value };
    }
  }
  return undefined;
};

/** Returns false and changes nothing without a body, or for invalid JSON in a jsonBody. */
export const setBodyText = (stub: StubJson, text: string): boolean => {
  const body = getBody(stub);
  const result = body?.type === "jsonBody" ? parse(text) : { value: text };
  if (!body || "error" in result) {
    return false;
  }
  put(stub["response"], body.type, result.value);
  return true;
};

const decode = (base64: string): string | undefined => {
  try {
    const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return undefined;
  }
};

const encode = (text: string): string =>
  btoa(Array.from(new TextEncoder().encode(text), byte => String.fromCharCode(byte)).join(""));

const convert = (text: string, type: BodyType): { value: any } | { error: string } => {
  if (type === "jsonBody") {
    return text === "" ? { value: {} } : parse(text);
  }
  return { value: type === "base64Body" ? encode(text) : text };
};

/**
 * Adds an empty body, or converts the present one and keeps its content.
 * Returns false and changes nothing when the content does not fit, or the stub already has a field of that type.
 */
export const setBodyType = (stub: StubJson, type: BodyType): boolean => {
  const current = getBody(stub);
  if (current?.type === type) {
    return true;
  }
  const text = current?.type === "base64Body" ? decode(current.text) : (current?.text ?? "");
  const result = text === undefined ? { error: "not a text" } : convert(text, type);
  if ("error" in result || read(stub, ["response", type]) !== undefined) {
    return false;
  }
  const response = ensure(stub, ["response"]);
  if (!response) {
    return false;
  }
  if (current) {
    renameKey(response, current.type, type);
  }
  put(response, type, result.value);
  return true;
};

export const removeBody = (stub: StubJson): void => {
  const body = getBody(stub);
  if (body) {
    remove(stub, ["response", body.type]);
  }
};

const TRANSFORMER = "response-template";
const TRANSFORMERS: JsonPath = ["response", "transformers"];

export const isTemplating = (stub: StubJson): boolean => {
  const transformers = read(stub, TRANSFORMERS);
  return Array.isArray(transformers) && transformers.includes(TRANSFORMER);
};

/** Returns false when the transformers of the stub are not a list. */
export const setTemplating = (stub: StubJson, on: boolean): boolean => {
  if (on) {
    return (
      !!ensure(stub, TRANSFORMERS, "array") &&
      !!MappingHelperService.helperAddResponseTemplatingTransformer(asMapping(stub))
    );
  }
  while (isTemplating(stub)) {
    removeItem(stub, TRANSFORMERS, read(stub, TRANSFORMERS).indexOf(TRANSFORMER));
  }
  return true;
};

/** The helpers only read and write the fields that the JSON has as well. */
const asMapping = (stub: StubJson): StubMapping => stub as unknown as StubMapping;

export interface WebhookRow {
  /** Address of the webhook, its position among all listeners. */
  index: number;
  url: string;
}

const LISTENERS: JsonPath = ["serveEventListeners"];

const isWebhook = (listener: unknown): listener is StubJson => isObject(listener) && listener["name"] === "webhook";

const webhookAt = (stub: StubJson, index: number): StubJson | undefined => {
  const listener = read(stub, LISTENERS)?.[index];
  return isWebhook(listener) ? listener : undefined;
};

export const webhooks = (stub: StubJson): WebhookRow[] => {
  const listeners = read(stub, LISTENERS);
  return (Array.isArray(listeners) ? listeners : []).flatMap((listener, index) => {
    const url = isWebhook(listener) ? (read(listener, ["parameters", "url"]) ?? "") : undefined;
    return url === undefined ? [] : [{ index, url: String(url) }];
  });
};

/** Adds a POST webhook with an empty JSON body. Returns its index, or -1 when the listeners are not a list. */
export const addWebhook = (stub: StubJson, url?: string): number => {
  const listeners = ensure(stub, LISTENERS, "array");
  if (!listeners) {
    return -1;
  }
  MappingHelperService.helperAddWebhook(asMapping(stub));
  const index = listeners.length - 1;
  if (url !== undefined) {
    setWebhookUrl(stub, index, url);
  }
  return index;
};

export const setWebhookUrl = (stub: StubJson, index: number, url: string): boolean => {
  const webhook = webhookAt(stub, index);
  const parameters = webhook && ensure(webhook, ["parameters"]);
  if (!parameters) {
    return false;
  }
  put(parameters, "url", url);
  return true;
};

export const removeWebhook = (stub: StubJson, index: number): void => {
  if (webhookAt(stub, index)) {
    removeItem(stub, LISTENERS, index);
  }
};
