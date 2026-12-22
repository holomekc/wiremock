import mimeDb from "mime-db";
import { isObject, isUnset, namedEntries, read, StubJson, toText } from "../../model/stub-form/json-tree";
import { getUrl } from "../../model/stub-form/request-form";
import { getOption } from "../../model/stub-form/stub-options";

export interface RawRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: string;
}

/** What the fields of the test contain. */
export interface TestRequest {
  method: string;
  url: string;
  headers: { name: string; value: string }[];
  body: string;
}

const TOKEN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;

const JSON_TYPE = "application/json";

const isContentType = (name: string): boolean => name.toLowerCase() === "content-type";

/** The value a matcher asks for literally. */
const literals = (stub: StubJson, key: string): TestRequest["headers"] =>
  namedEntries(stub, ["request", key]).flatMap(([name, matcher]) =>
    isObject(matcher) && typeof matcher["equalTo"] === "string" ? [{ name, value: matcher["equalTo"] }] : []
  );

const guessContentType = (stub: StubJson): string => {
  const matcher = namedEntries(stub, ["request", "headers"]).find(([name]) => isContentType(name))?.[1];
  const texts = Object.values(matcher ?? {}).filter(value => typeof value === "string");
  const known = texts.find(text => text in mimeDb);
  return known ?? (texts.some(text => text.includes("xml")) ? "application/xml" : JSON_TYPE);
};

const bodyOf = (stub: StubJson): string => {
  const patterns = read(stub, ["request", "bodyPatterns"]);
  for (const pattern of Array.isArray(patterns) ? patterns : []) {
    const value = pattern?.equalTo ?? pattern?.equalToJson ?? pattern?.equalToXml;
    if (!isUnset(value)) {
      return typeof value === "string" ? value : toText(value);
    }
  }
  return "";
};

/** A request that most likely matches. */
export const requestFor = (stub: StubJson): TestRequest => {
  const method = getOption(stub, "method") ?? "ANY";
  const query = literals(stub, "queryParameters")
    .map(({ name, value }) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`)
    .join("&");
  const url = getUrl(stub).value || "/";
  const headers = literals(stub, "headers");
  const body = bodyOf(stub);
  if (body && !headers.some(({ name }) => isContentType(name))) {
    headers.push({ name: "Content-Type", value: guessContentType(stub) });
  }
  return {
    method: method === "ANY" ? "GET" : method,
    url: url + (query && (url.includes("?") ? "&" : "?")) + query,
    headers,
    body,
  };
};

/** Value of the Content-Type header, empty without one. */
export const contentTypeOf = ({ headers }: TestRequest): string =>
  headers.find(({ name }) => isContentType(name.trim()))?.value ?? "";

/** What is sent. Rows without any text are left out. */
export const rawRequestOf = ({ method, url, headers, body }: TestRequest): RawRequest | { error: string } => {
  if (!url.trim()) {
    return { error: "No URL" };
  }
  const result: RawRequest = { method, url: url.trim(), headers: {}, body: body.trim() ? body : undefined };
  for (const { name, value } of headers) {
    const trimmed = name.trim();
    if (!trimmed && !value.trim()) {
      continue;
    }
    if (!TOKEN.test(trimmed)) {
      return { error: `Invalid header: ${trimmed || value}` };
    }
    result.headers[trimmed] = value.trim();
  }
  return result;
};
