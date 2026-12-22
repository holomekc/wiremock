import { isObject, put, read, toText } from "../../model/stub-form/json-tree";

/** What stands for any character. The first one that fits is taken. */
const CHARACTERS = "1aA" + Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join("");
const MAX_REPEAT = 1000;

const matches = (regex: string, text: string): boolean => {
  try {
    return new RegExp(`^(?:${regex})$`).test(text);
  } catch {
    return false;
  }
};

/** A short text that matches all of the regex. Undefined if none is found. */
export const regexSample = (regex: string): string | undefined => {
  let at = 0;
  const take = (token: RegExp): string => {
    const text = token.exec(regex.slice(at))?.[0] ?? "";
    at += text.length;
    return text;
  };

  const alternatives = (): string => {
    const first = sequence();
    while (take(/^\|/)) {
      sequence();
    }
    return first;
  };
  const sequence = (): string => {
    let text = "";
    while (at < regex.length && !"|)".includes(regex[at])) {
      const unit = atom();
      const quantifier = take(/^(?:[*+?]|\{\d+(?:,\d*)?\})[?+]?/);
      const min = Number(/\d+/.exec(quantifier)?.[0] ?? 1);
      text += unit.repeat(Math.min(MAX_REPEAT, Math.max(1, min)));
    }
    return text;
  };
  const atom = (): string => {
    // the check at the end tells whether what they ask for is there
    const lookaround = take(/^\(\?<?[=!]/);
    if (lookaround || take(/^\((?:\?(?::|<\w+>))?/)) {
      const text = alternatives();
      take(/^\)/);
      return lookaround ? "" : text;
    }
    const some = take(/^(?:\[\^?\]?(?:\\.|[^\]\\])*\]|\\.|\.)/);
    if (some) {
      return [...CHARACTERS].find(character => matches(some, character)) ?? "";
    }
    return take(/^[\s\S]/).replace(/[$^]/, "");
  };

  const sample = alternatives();
  return matches(regex, sample) ? sample : undefined;
};

/** A value that matches. Undefined if none is known. */
export const sampleOf = (matcher: unknown): string | undefined => {
  if (!isObject(matcher)) {
    return undefined;
  }
  const value = matcher["equalTo"] ?? matcher["contains"] ?? matcher["equalToJson"] ?? matcher["equalToXml"];
  if (value !== undefined) {
    return typeof value === "string" ? value : toText(value);
  }
  return typeof matcher["matches"] === "string" ? regexSample(matcher["matches"]) : undefined;
};

/** $.a['b'], also with one condition: $.a[?(@.b > 1)] */
const JSON_PATH =
  /^\$((?:\.[\w-]+|\['[^']+'\])*)(?:\[\?\s*\(\s*@((?:\.[\w-]+)+)\s*(?:(==|>=|<=|>|<)\s*('[^']*'|"[^"]*"|-?\d+(?:\.\d+)?|true|false|null)\s*)?\)\s*\])?$/;

const keysOf = (path: string): string[] =>
  [...path.matchAll(/\.([\w-]+)|\['([^']+)'\]/g)].map(([, name, quoted]) => name ?? quoted);

const operandOf = (operator: string | undefined, operand: string | undefined): unknown => {
  if (operand === undefined) {
    return "1";
  }
  const value = JSON.parse(operand.replace(/^'(.*)'$/, (_, text) => JSON.stringify(text)));
  return typeof value === "number" ? value + (operator === ">" ? 1 : operator === "<" ? -1 : 0) : value;
};

/** Keeps what is there already. */
const place = (root: object, keys: string[], value: unknown): void => {
  let node: any = root;
  for (const [index, key] of keys.entries()) {
    const last = index === keys.length - 1;
    if (read(node, [key]) === undefined) {
      put(node, key, last ? value : {});
    } else if (last && Array.isArray(node[key]) && Array.isArray(value)) {
      node[key].push(...value);
    }
    node = node[key];
    if (!isObject(node)) {
      return;
    }
  }
};

/** A JSON object with what the matchesJsonPath matchers look for. Undefined if it understands none of them. */
export const jsonPathSample = (matchers: unknown[]): object | undefined => {
  const root = {};
  for (const matcher of matchers) {
    const expression = isObject(matcher) ? matcher["expression"] : matcher;
    const parts = typeof expression === "string" && JSON_PATH.exec(expression.trim());
    if (!parts) {
      continue;
    }
    const [, path, field, operator, operand] = parts;
    const keys = keysOf(path);
    if (!field) {
      place(root, keys, sampleOf(matcher) ?? "1");
      continue;
    }
    const target = keys.length > 0 ? {} : root;
    place(target, keysOf(field), operandOf(operator, operand));
    place(root, keys, [target]);
  }
  return Object.keys(root).length > 0 ? root : undefined;
};
