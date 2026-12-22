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

const TOKEN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;

const JSON_TYPE = "application/json";

const isContentType = (name: string): boolean => name.toLowerCase() === "content-type";

/** The value a matcher asks for literally. */
const literals = (stub: StubJson, key: string): [string, string][] =>
  namedEntries(stub, ["request", key]).flatMap(([name, matcher]) =>
    isObject(matcher) && typeof matcher["equalTo"] === "string" ? [[name, matcher["equalTo"]]] : []
  );

const guessContentType = (stub: StubJson): string => {
  const matcher = namedEntries(stub, ["request", "headers"]).find(([name]) => isContentType(name))?.[1];
  const texts = Object.values(matcher ?? {}).filter(value => typeof value === "string");
  const known = texts.find(text => text in mimeDb);
  return known ?? (texts.some(text => text.includes("xml")) ? "application/xml" : JSON_TYPE);
};

const bodyOf = (stub: StubJson): string | undefined => {
  const patterns = read(stub, ["request", "bodyPatterns"]);
  for (const pattern of Array.isArray(patterns) ? patterns : []) {
    const value = pattern?.equalTo ?? pattern?.equalToJson ?? pattern?.equalToXml;
    if (!isUnset(value)) {
      return typeof value === "string" ? value : toText(value);
    }
  }
  return undefined;
};

/** A request that most likely matches, as text to edit: request line, headers, empty line and body. */
export const requestFor = (stub: StubJson): string => {
  const method = getOption(stub, "method") ?? "ANY";
  const query = literals(stub, "queryParameters")
    .map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`)
    .join("&");
  const url = getUrl(stub).value || "/";
  const headers = literals(stub, "headers");
  if (!headers.some(([name]) => isContentType(name))) {
    headers.push(["content-type", guessContentType(stub)]);
  }
  const body = bodyOf(stub);
  return [
    `${method === "ANY" ? "GET" : method} ${url}${query && (url.includes("?") ? "&" : "?")}${query}`,
    ...headers.map(([name, value]) => `${name}: ${value}`),
    ...(body === undefined ? [] : ["", body]),
  ].join("\n");
};

export const parseRequest = (text: string): RawRequest | { error: string } => {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const [, method = "", url = ""] = /^\s*(\S*)\s*(.*?)\s*$/.exec(lines[0])!;
  if (!url) {
    return { error: "No URL" };
  }
  if (!TOKEN.test(method)) {
    return { error: `Invalid method: ${method}` };
  }
  const end = lines.findIndex((line, index) => index > 0 && line.trim() === "");
  const headers: Record<string, string> = {};
  for (const line of lines.slice(1, end < 0 ? undefined : end)) {
    const colon = line.indexOf(":");
    const name = line.substring(0, colon).trim();
    if (!TOKEN.test(name)) {
      return { error: `Invalid header: ${line}` };
    }
    headers[name] = line.substring(colon + 1).trim();
  }
  const body = end < 0 ? "" : lines.slice(end + 1).join("\n");
  return { method: method.toUpperCase(), url, headers, body: body.trim() ? body : undefined };
};
