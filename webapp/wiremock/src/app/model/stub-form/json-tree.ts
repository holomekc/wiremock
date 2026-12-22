import { JsonNumber, parseJson } from "../json-number";

/** The stub exactly as it is in its JSON. Fields the form does not know stay in it untouched. */
export type StubJson = Record<string, any>;

export type JsonPath = readonly string[];

/** Objects and arrays the form added. Only these are removed again when they become empty. */
const created = new WeakSet<object>();

export const isObject = (value: unknown): value is StubJson =>
  typeof value === "object" && value !== null && !Array.isArray(value) && !(value instanceof JsonNumber);

export const isUnset = (value: unknown): value is null | undefined => value === null || value === undefined;

/** Deep copy with the fields that end up in the JSON. */
export const copy = (value: object): StubJson => parseJson(JSON.stringify(value));

export const toText = (value: unknown): string => JSON.stringify(value, null, 2);

export const parse = (text: string): { value: any } | { error: string } => {
  try {
    return { value: parseJson(text) };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
};

/** Sets a key as own property, so that names such as __proto__ are kept as well. An existing key keeps its position. */
export const put = (target: StubJson, key: string, value: unknown): void => {
  Object.defineProperty(target, key, { value, enumerable: true, configurable: true, writable: true });
};

export const read = (root: StubJson, path: JsonPath): any =>
  path.reduce<any>((node, key) => (isObject(node) && Object.hasOwn(node, key) ? node[key] : undefined), root);

/** Container at the path. Missing ones are created. Undefined when a value of another type is in the way. */
export const ensure = (root: StubJson, path: JsonPath, leaf: "object" | "array" = "object"): any => {
  let node: any = root;
  for (const [index, key] of path.entries()) {
    const array = leaf === "array" && index === path.length - 1;
    if (isUnset(read(node, [key]))) {
      const container = array ? [] : {};
      created.add(container);
      put(node, key, container);
    }
    node = node[key];
    if (array ? !Array.isArray(node) : !isObject(node)) {
      return undefined;
    }
  }
  return node;
};

/** Removes the container at the path and its parents, as long as they are empty and were created by the form. */
export const prune = (root: StubJson, path: JsonPath): void => {
  for (let length = path.length; length > 0; length--) {
    const node = read(root, path.slice(0, length));
    if (isUnset(node) || !created.has(node) || Object.keys(node).length > 0) {
      return;
    }
    delete read(root, path.slice(0, length - 1))[path[length - 1]];
  }
};

export const remove = (root: StubJson, path: JsonPath): void => {
  const parent = path.slice(0, -1);
  const node = read(root, parent);
  if (isObject(node)) {
    delete node[path[path.length - 1]];
    prune(root, parent);
  }
};

/** Renames a key without moving it. The object itself stays the same. */
export const renameKey = (target: StubJson, from: string, to: string): void => {
  const entries = Object.entries(target).filter(([key]) => key === from || key !== to);
  Object.keys(target).forEach(key => delete target[key]);
  entries.forEach(([key, value]) => put(target, key === from ? to : key, value));
};

/** Entries of a map of names, e.g. headers. Empty when it is missing or something else. */
export const namedEntries = (root: StubJson, path: JsonPath): [string, any][] => {
  const map = read(root, path);
  return isObject(map) ? Object.entries(map) : [];
};

/** Adds a name to a map. Returns its index, or -1 when it is taken. The entry without a name is reused. */
export const addNamed = (root: StubJson, path: JsonPath, name: string, value: unknown): number => {
  const map = ensure(root, path);
  if (!map) {
    return -1;
  }
  if (!Object.hasOwn(map, name)) {
    put(map, name, value);
  } else if (name !== "") {
    return -1;
  }
  return Object.keys(map).indexOf(name);
};

/** Renames an entry of a map. Returns its index, or -1 when it does not exist or the name is taken. */
export const renameNamed = (root: StubJson, path: JsonPath, index: number, name: string): number => {
  const current = namedEntries(root, path)[index]?.[0];
  if (current === undefined) {
    return -1;
  }
  const map = read(root, path);
  if (name !== current) {
    if (Object.hasOwn(map, name)) {
      return -1;
    }
    renameKey(map, current, name);
  }
  return Object.keys(map).indexOf(name);
};

export const removeNamed = (root: StubJson, path: JsonPath, index: number): void => {
  const name = namedEntries(root, path)[index]?.[0];
  if (name !== undefined) {
    remove(root, [...path, name]);
  }
};

export const removeItem = (root: StubJson, path: JsonPath, index: number): void => {
  const list = read(root, path);
  if (Array.isArray(list)) {
    list.splice(index, 1);
    prune(root, path);
  }
};

/** Compares JSON values. The order of keys does not matter, the order of arrays does. */
export const jsonEquals = (a: any, b: any): boolean => {
  if (a === b) {
    return true;
  }
  if (typeof a !== "object" || typeof b !== "object" || isUnset(a) || isUnset(b)) {
    return false;
  }
  const keys = Object.keys(a);
  return (
    isObject(a) === isObject(b) &&
    keys.length === Object.keys(b).length &&
    keys.every(key => Object.hasOwn(b, key) && jsonEquals(a[key], b[key]))
  );
};
