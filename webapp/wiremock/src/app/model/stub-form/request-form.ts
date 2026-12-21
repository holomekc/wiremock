import {
  addNamed,
  ensure,
  isObject,
  isUnset,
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

export type RequestRowKind = "header" | "query" | "cookie" | "body" | "multipart";

/** Address of a row: its position among the rows of the same kind. */
export interface RequestRowRef {
  kind: RequestRowKind;
  index: number;
}

export interface RequestRow extends RequestRowRef {
  /** Empty for body patterns. */
  name: string;
  /** Empty for a complex matcher. */
  operator: string;
  /** Text of the value. JSON text for an object of equalToJson, empty for operators without value. */
  value: string;
  /** The form can only show the JSON of the matcher and remove it. */
  complex: boolean;
  /** JSON text of a complex matcher. */
  json?: string;
}

const PATHS: Record<RequestRowKind, JsonPath> = {
  header: ["request", "headers"],
  query: ["request", "queryParameters"],
  cookie: ["request", "cookies"],
  body: ["request", "bodyPatterns"],
  multipart: ["request", "multipartPatterns"],
};

/** Matchers without a value, with what the form writes for them. */
const WITHOUT_VALUE: Record<string, unknown> = { absent: true, anything: "anything" };

const TEXT_OPERATORS = [
  "equalTo",
  "contains",
  "doesNotContain",
  "matches",
  "doesNotMatch",
  "equalToJson",
  "matchesJsonPath",
  "matchesJsonSchema",
  "equalToXml",
  "matchesXPath",
  "matchesPathTemplate",
  "before",
  "after",
  "equalToDateTime",
  "absent",
  "anything",
];

/** Operators the form offers and understands for a kind of row. Multipart patterns are always complex. */
export const REQUEST_OPERATORS: Record<RequestRowKind, readonly string[]> = {
  header: TEXT_OPERATORS,
  query: TEXT_OPERATORS,
  cookie: TEXT_OPERATORS,
  body: [...TEXT_OPERATORS, "binaryEqualTo"],
  multipart: [],
};

export const hasValue = (operator: string): boolean => !Object.hasOwn(WITHOUT_VALUE, operator);

const isNamed = (kind: RequestRowKind): boolean => kind !== "body" && kind !== "multipart";

const isSimple = (kind: RequestRowKind, matcher: unknown): matcher is StubJson => {
  if (!isObject(matcher) || Object.keys(matcher).length !== 1) {
    return false;
  }
  const [operator, value] = Object.entries(matcher)[0];
  return (
    REQUEST_OPERATORS[kind].includes(operator) &&
    (typeof value === "string" || operator === "equalToJson" || (operator === "absent" && value === true))
  );
};

const toRow = (kind: RequestRowKind, index: number, name: string, matcher: unknown): RequestRow => {
  if (!isSimple(kind, matcher)) {
    return { kind, index, name, operator: "", value: "", complex: true, json: toText(matcher) };
  }
  const [operator, value] = Object.entries(matcher)[0];
  const text = typeof value === "string" ? value : toText(value);
  return { kind, index, name, operator, value: hasValue(operator) ? text : "", complex: false };
};

const rowsOf = (stub: StubJson, kind: RequestRowKind): RequestRow[] => {
  if (isNamed(kind)) {
    return namedEntries(stub, PATHS[kind]).map(([name, matcher], index) => toRow(kind, index, name, matcher));
  }
  const patterns = read(stub, PATHS[kind]);
  return Array.isArray(patterns)
    ? patterns.map((pattern, index) => {
        const name = kind === "multipart" && typeof pattern?.name === "string" ? pattern.name : "";
        return toRow(kind, index, name, pattern);
      })
    : [];
};

/** Headers, query parameters, cookies, body and multipart patterns, each in the order of the stub. */
export const requestRows = (stub: StubJson): RequestRow[] =>
  (Object.keys(PATHS) as RequestRowKind[]).flatMap(kind => rowsOf(stub, kind));

const matcherOf = (operator: string, value: string): StubJson => ({
  [operator]: hasValue(operator) ? value : WITHOUT_VALUE[operator],
});

/**
 * Adds a row at the end and returns its index, or -1 when the name is taken.
 * A row that has no name yet is returned instead of adding a second one.
 */
export const addRequestRow = (
  stub: StubJson,
  kind: Exclude<RequestRowKind, "multipart">,
  name = "",
  operator = kind === "body" ? "matchesJsonPath" : "equalTo",
  value = ""
): number => {
  const matcher = matcherOf(operator, value);
  if (isNamed(kind)) {
    return addNamed(stub, PATHS[kind], name, matcher);
  }
  const patterns = ensure(stub, PATHS[kind], "array");
  return patterns ? patterns.push(matcher) - 1 : -1;
};

/** Returns the index of the row, which only changes for numeric names, or -1 when the name is taken. */
export const renameRequestRow = (stub: StubJson, row: RequestRowRef, name: string): number =>
  isNamed(row.kind) ? renameNamed(stub, PATHS[row.kind], row.index, name) : -1;

/** The matcher object in the stub, if the form can edit it. */
const editableMatcher = (stub: StubJson, { kind, index }: RequestRowRef): StubJson | undefined => {
  const matcher = isNamed(kind) ? namedEntries(stub, PATHS[kind])[index]?.[1] : read(stub, PATHS[kind])?.[index];
  return isSimple(kind, matcher) ? matcher : undefined;
};

/** Keeps the value as text. Returns false for a complex row or an operator that is unknown for the kind. */
export const setRequestOperator = (stub: StubJson, row: RequestRowRef, operator: string): boolean => {
  const matcher = editableMatcher(stub, row);
  if (!matcher || !REQUEST_OPERATORS[row.kind].includes(operator)) {
    return false;
  }
  const current = toRow(row.kind, row.index, "", matcher);
  if (operator !== current.operator) {
    delete matcher[current.operator];
    Object.assign(matcher, matcherOf(operator, current.value));
  }
  return true;
};

/** Returns false and changes nothing for a complex row, or when an object of equalToJson would get invalid JSON. */
export const setRequestValue = (stub: StubJson, row: RequestRowRef, value: string): boolean => {
  const matcher = editableMatcher(stub, row);
  const operator = matcher && Object.keys(matcher)[0];
  if (!matcher || !operator || !hasValue(operator)) {
    return false;
  }
  if (typeof matcher[operator] === "string") {
    matcher[operator] = value;
    return true;
  }
  const result = parse(value);
  // WireMock reads a string here as JSON text, so it would no longer be the value that was typed.
  if ("error" in result || typeof result.value === "string") {
    return false;
  }
  matcher[operator] = result.value;
  return true;
};

export const removeRequestRow = (stub: StubJson, { kind, index }: RequestRowRef): void =>
  isNamed(kind) ? removeNamed(stub, PATHS[kind], index) : removeItem(stub, PATHS[kind], index);

/** In the order WireMock looks for them. */
export const URL_TYPES = ["url", "urlPattern", "urlPath", "urlPathPattern", "urlPathTemplate"] as const;

export type UrlType = (typeof URL_TYPES)[number];

/** The type is undefined when any url matches. */
export const getUrl = (stub: StubJson): { type: UrlType | undefined; value: string } => {
  const type = URL_TYPES.find(key => !isUnset(read(stub, ["request", key])));
  return { type, value: type ? String(stub["request"][type]) : "" };
};

/** Keeps the value, undefined removes it. Returns false when the stub already has another field of that type. */
export const setUrlType = (stub: StubJson, type: UrlType | undefined): boolean => {
  const current = getUrl(stub).type;
  if (type === current) {
    return true;
  }
  if (!type) {
    remove(stub, ["request", current!]);
    return true;
  }
  const request = ensure(stub, ["request"]);
  if (!request || !isUnset(request[type])) {
    return false;
  }
  if (current) {
    renameKey(request, current, type);
  } else {
    put(request, type, "");
  }
  return true;
};

/** Without a type a value other than blank becomes a urlPath. */
export const setUrlValue = (stub: StubJson, value: string): boolean => {
  const { type } = getUrl(stub);
  if (!type && value === "") {
    return true;
  }
  const request = ensure(stub, ["request"]);
  if (!request) {
    return false;
  }
  put(request, type ?? "urlPath", value);
  return true;
};
