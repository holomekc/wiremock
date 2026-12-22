import mimeDb from "mime-db";
import { isObject, isUnset, namedEntries, read, StubJson, toText } from "../../model/stub-form/json-tree";
import { getUrl } from "../../model/stub-form/request-form";
import { getOption } from "../../model/stub-form/stub-options";
import { NearMissDiff } from "../../services/near-miss-diff";
import { jsonPathSample, regexSample, sampleOf } from "./samples";

export interface RawRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: string;
}

export interface TestField {
  name: string;
  value: string;
  /** What the mapping asks for, if no value is known that fits. */
  hint?: string;
}

/** What the fields of the test contain. */
export interface TestRequest {
  method: string;
  url: string;
  query: TestField[];
  headers: TestField[];
  body: string;
}

const TOKEN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;

const JSON_TYPE = "application/json";
const FORM_TYPE = "application/x-www-form-urlencoded";
const USUAL_TYPES = [JSON_TYPE, "application/xml", FORM_TYPE, "text/plain", "text/html"];

/** Matchers a request without the value fulfils. */
const WITHOUT_VALUE = ["absent", "anything", "doesNotMatch", "doesNotContain"];

const isContentType = (name: string): boolean => name.toLowerCase() === "content-type";

const fieldOf = (name: string, matcher: unknown): TestField => {
  const value = sampleOf(matcher);
  return value === undefined ? { name, value: "", hint: NearMissDiff.describe(matcher) } : { name, value };
};

/** A field for every value the mapping asks for. */
const fieldsOf = (stub: StubJson, key: string): TestField[] =>
  namedEntries(stub, ["request", key]).flatMap(([name, matcher]) => {
    const several = matcher?.hasExactly ?? matcher?.includes;
    const matchers: unknown[] = Array.isArray(several) ? several : [matcher];
    return matchers
      .filter(one => isObject(one) && !WITHOUT_VALUE.some(operator => operator in one))
      .map(one => fieldOf(name, one));
  });

const encode = (fields: TestField[]): string =>
  fields.map(({ name, value }) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`).join("&");

const urlOf = (stub: StubJson): string => {
  const { type, value } = getUrl(stub);
  if (type === "urlPattern" || type === "urlPathPattern") {
    return regexSample(value) ?? value;
  }
  if (type === "urlPathTemplate") {
    return value.replace(/\{([^}]+)\}/g, (_, name) =>
      encodeURIComponent(sampleOf(read(stub, ["request", "pathParameters", name])) ?? "1")
    );
  }
  return value || "/";
};

const guessContentType = (stub: StubJson): string => {
  const matcher = namedEntries(stub, ["request", "headers"]).find(([name]) => isContentType(name))?.[1];
  const texts = Object.values(matcher ?? {}).filter(value => typeof value === "string");
  const known =
    texts.find(text => text in mimeDb) ?? USUAL_TYPES.find(type => texts.some(text => text && type.includes(text)));
  return known ?? (texts.some(text => text.includes("xml")) ? "application/xml" : JSON_TYPE);
};

/** A text that only fits the matcher, such as "xml", is no content type yet. */
const headersOf = (stub: StubJson): TestField[] =>
  fieldsOf(stub, "headers").map(field =>
    isContentType(field.name) && !field.value.includes("/")
      ? { name: field.name, value: guessContentType(stub) }
      : field
  );

const bodyOf = (stub: StubJson): string => {
  const patterns: unknown = read(stub, ["request", "bodyPatterns"]);
  const matchers = Array.isArray(patterns) ? patterns.filter(isObject) : [];
  const exact = matchers.find(matcher => ["equalTo", "equalToJson", "equalToXml"].some(key => !isUnset(matcher[key])));
  if (exact) {
    return sampleOf(exact)!;
  }
  const json = jsonPathSample(matchers.map(matcher => matcher["matchesJsonPath"]));
  return json ? toText(json) : (matchers.map(sampleOf).find(sample => sample) ?? "");
};

const credentialsOf = (stub: StubJson): TestField[] => {
  const { username, password } = read(stub, ["request", "basicAuthCredentials"]) ?? {};
  if (typeof username !== "string" || typeof password !== "string") {
    return [];
  }
  const bytes = new TextEncoder().encode(`${username}:${password}`);
  return [{ name: "Authorization", value: "Basic " + btoa(String.fromCharCode(...bytes)) }];
};

/** A request that most likely matches. */
export const requestFor = (stub: StubJson): TestRequest => {
  const method = getOption(stub, "method") ?? "ANY";
  const headers = [...headersOf(stub), ...credentialsOf(stub)];
  const form = encode(fieldsOf(stub, "formParameters"));
  const body = bodyOf(stub) || form;
  if (body && !headers.some(({ name }) => isContentType(name))) {
    headers.push({ name: "Content-Type", value: form ? FORM_TYPE : guessContentType(stub) });
  }
  return {
    method: method !== "ANY" ? method : body ? "POST" : "GET",
    url: urlOf(stub),
    query: fieldsOf(stub, "queryParameters"),
    headers,
    body,
  };
};

/** Value of the Content-Type header, empty without one. */
export const contentTypeOf = ({ headers }: TestRequest): string =>
  headers.find(({ name }) => isContentType(name.trim()))?.value ?? "";

/** Rows without any text are left out, and those that wait for a value. */
const filled = (fields: TestField[]): TestField[] =>
  fields
    .map(({ name, value, hint }) => ({ name: name.trim(), value: value.trim(), hint }))
    .filter(({ name, value, hint }) => value || (name && !hint));

/** What is sent. */
export const rawRequestOf = (request: TestRequest): RawRequest | { error: string } => {
  const { method, body } = request;
  const url = request.url.trim();
  if (!url) {
    return { error: "No URL" };
  }
  const query = filled(request.query);
  const nameless = query.find(({ name }) => !name);
  if (nameless) {
    return { error: `Invalid query: ${nameless.value}` };
  }
  const headers: Record<string, string> = {};
  for (const { name, value } of filled(request.headers)) {
    if (!TOKEN.test(name)) {
      return { error: `Invalid header: ${name || value}` };
    }
    headers[name] = value;
  }
  const separator = query.length === 0 ? "" : url.includes("?") ? "&" : "?";
  return { method, url: url + separator + encode(query), headers, body: body.trim() ? body : undefined };
};
