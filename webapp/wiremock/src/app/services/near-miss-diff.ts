import { JsonNumber, parseJson, sameNumber } from "../model/json-number";
import { LoggedRequest } from "../model/wiremock/logged-request";

/** unknown: the webapp cannot tell, only the server knows. Never guess a match. */
export type DiffStatus = "match" | "mismatch" | "unknown";

export interface DiffSection {
  part: string;
  status: DiffStatus;
  expected: string;
  actual: string;
}

type Values = string[] | undefined;

const ABSENT = "(absent)";

/**
 * Which parts of a request a stub would match, as far as the webapp can tell. The near-miss
 * distance comes from the server; this only explains it. Parts the stub does not constrain are
 * left out, matchers it does not know are "unknown".
 */
export class NearMissDiff {
  static of(stubMapping: any, request: LoggedRequest): DiffSection[] {
    const pattern = stubMapping?.request || {};
    const sections: DiffSection[] = [NearMissDiff.method(pattern, request)];

    const url = NearMissDiff.url(pattern, request);
    if (url) {
      sections.push(url);
    }

    NearMissDiff.keyed(sections, "Header", pattern.headers, key => NearMissDiff.headerValues(request, key));
    NearMissDiff.keyed(sections, "Query", pattern.queryParameters, key => request.queryValues()[key]);
    NearMissDiff.keyed(sections, "Cookie", pattern.cookies, key => NearMissDiff.toValues(request.cookies?.[key]));

    for (const bodyPattern of pattern.bodyPatterns || []) {
      sections.push(NearMissDiff.section("Body", bodyPattern, request.body ? [request.body] : undefined, request));
    }

    if (stubMapping?.requiredScenarioState) {
      sections.push(
        NearMissDiff.unknown("Scenario", `${stubMapping.scenarioName} in state "${stubMapping.requiredScenarioState}"`)
      );
    }
    if (pattern.basicAuthCredentials) {
      sections.push(NearMissDiff.unknown("Basic auth", "basic auth credentials"));
    }
    if (pattern.formParameters) {
      sections.push(NearMissDiff.unknown("Form", Object.keys(pattern.formParameters).join(", ")));
    }
    if (pattern.multipartPatterns) {
      sections.push(NearMissDiff.unknown("Multipart", `${pattern.multipartPatterns.length} multipart pattern(s)`));
    }
    if (pattern.customMatcher) {
      sections.push(NearMissDiff.unknown("Custom matcher", pattern.customMatcher.name || "custom matcher"));
    }
    return sections;
  }

  private static method(pattern: any, request: LoggedRequest): DiffSection {
    const expected = pattern.method || "ANY";
    const status = expected === "ANY" || expected === request.method ? "match" : "mismatch";
    return { part: "Method", status, expected, actual: request.method };
  }

  private static url(pattern: any, request: LoggedRequest): DiffSection | undefined {
    const url = request.url;
    const path = url.split("?")[0];
    const section = (expected: string, actual: string, status: DiffStatus): DiffSection => ({
      part: "URL",
      status,
      expected,
      actual,
    });

    if (pattern.url !== undefined) {
      return section(`url equalTo "${pattern.url}"`, url, NearMissDiff.is(pattern.url === url));
    }
    if (pattern.urlPath !== undefined) {
      return section(`urlPath equalTo "${pattern.urlPath}"`, path, NearMissDiff.is(pattern.urlPath === path));
    }
    if (pattern.urlPattern !== undefined) {
      return section(`url matches "${pattern.urlPattern}"`, url, NearMissDiff.regex(pattern.urlPattern, url));
    }
    if (pattern.urlPathPattern !== undefined) {
      return section(
        `urlPath matches "${pattern.urlPathPattern}"`,
        path,
        NearMissDiff.regex(pattern.urlPathPattern, path)
      );
    }
    if (pattern.urlPathTemplate !== undefined) {
      const regex = pattern.urlPathTemplate
        .split(/\{[^}]+\}/)
        .map((literal: string) => literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
        .join("[^/]+");
      return section(`urlPathTemplate "${pattern.urlPathTemplate}"`, path, NearMissDiff.regex(regex, path));
    }
    return undefined;
  }

  private static keyed(
    sections: DiffSection[],
    part: string,
    patterns: { [key: string]: any } | undefined,
    valuesOf: (key: string) => Values
  ) {
    for (const [key, valuePattern] of Object.entries(patterns || {})) {
      sections.push(NearMissDiff.section(`${part} "${key}"`, valuePattern, valuesOf(key)));
    }
  }

  private static section(part: string, valuePattern: any, values: Values, request?: LoggedRequest): DiffSection {
    return {
      part,
      status: NearMissDiff.matchAny(valuePattern, values, request),
      expected: NearMissDiff.describe(valuePattern),
      actual: values ? values.join(", ") : ABSENT,
    };
  }

  private static unknown(part: string, expected: string): DiffSection {
    return { part, status: "unknown", expected, actual: "" };
  }

  /** Like WireMock: a multi-valued header or parameter matches when any of its values does. */
  private static matchAny(valuePattern: any, values: Values, request?: LoggedRequest): DiffStatus {
    if (valuePattern?.absent !== undefined) {
      return NearMissDiff.is((values === undefined) === Boolean(valuePattern.absent));
    }
    if (values === undefined) {
      return NearMissDiff.isPositive(valuePattern) ? "mismatch" : "unknown";
    }
    if (valuePattern?.binaryEqualTo !== undefined) {
      return NearMissDiff.is(valuePattern.binaryEqualTo === request?.bodyAsBase64);
    }
    const statuses = values.map(value => NearMissDiff.matchValue(valuePattern, value));
    if (statuses.includes("match")) {
      return "match";
    }
    return statuses.includes("unknown") ? "unknown" : "mismatch";
  }

  /** It never matches without a value. A path as an object can ask for "absent". */
  private static isPositive(valuePattern: any): boolean {
    const matchers = ["equalTo", "contains", "matches", "equalToJson", "equalToXml", "binaryEqualTo"];
    return (
      [...matchers, "before", "after", "equalToDateTime"].some(key => valuePattern?.[key] !== undefined) ||
      ["matchesJsonPath", "matchesXPath"].some(key => typeof valuePattern?.[key] === "string")
    );
  }

  private static matchValue(valuePattern: any, value: string): DiffStatus {
    if (valuePattern.equalTo !== undefined) {
      return valuePattern.caseInsensitive
        ? NearMissDiff.is(String(valuePattern.equalTo).toLowerCase() === value.toLowerCase())
        : NearMissDiff.is(valuePattern.equalTo === value);
    }
    if (valuePattern.contains !== undefined) {
      return NearMissDiff.is(value.includes(valuePattern.contains));
    }
    if (valuePattern.doesNotContain !== undefined) {
      return NearMissDiff.is(!value.includes(valuePattern.doesNotContain));
    }
    if (valuePattern.matches !== undefined) {
      return NearMissDiff.regex(valuePattern.matches, value);
    }
    if (valuePattern.doesNotMatch !== undefined) {
      return NearMissDiff.not(NearMissDiff.regex(valuePattern.doesNotMatch, value));
    }
    if (valuePattern.equalToJson !== undefined) {
      return NearMissDiff.json(valuePattern, value);
    }
    if (valuePattern.equalToXml !== undefined) {
      return valuePattern.equalToXml.trim() === value.trim() ? "match" : "unknown";
    }
    return "unknown";
  }

  private static json(valuePattern: any, value: string): DiffStatus {
    const expectedText =
      typeof valuePattern.equalToJson === "string"
        ? valuePattern.equalToJson
        : JSON.stringify(valuePattern.equalToJson);
    const expected = NearMissDiff.parseJson(expectedText);
    const actual = NearMissDiff.parseJson(value);
    if (expected === undefined) {
      return "unknown";
    }
    if (actual === undefined) {
      // WireMock never matches a body that is no JSON
      return "mismatch";
    }
    const equal = NearMissDiff.deepEqual(expected.json, actual.json);
    if (equal) {
      return "match";
    }
    const relaxed =
      valuePattern.ignoreArrayOrder || valuePattern.ignoreExtraElements || expectedText.includes("${json-unit.");
    return relaxed ? "unknown" : "mismatch";
  }

  private static parseJson(text: string): { json: any } | undefined {
    try {
      return { json: parseJson(text) };
    } catch {
      return undefined;
    }
  }

  private static deepEqual(a: any, b: any): boolean {
    if (a === b || sameNumber(a, b)) {
      return true;
    }
    if (a instanceof JsonNumber || b instanceof JsonNumber) {
      return false;
    }
    if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) {
      return false;
    }
    if (Array.isArray(a) !== Array.isArray(b)) {
      return false;
    }
    const keys = Object.keys(a);
    return (
      keys.length === Object.keys(b).length &&
      keys.every(key => Object.prototype.hasOwnProperty.call(b, key) && NearMissDiff.deepEqual(a[key], b[key]))
    );
  }

  /** Java regexes must match the whole value. Unknown when JavaScript cannot read the regex. */
  private static regex(regex: string, value: string): DiffStatus {
    try {
      return NearMissDiff.is(new RegExp(`^(?:${regex})$`).test(value));
    } catch {
      return "unknown";
    }
  }

  /** The matcher as one line. */
  static describe(valuePattern: any): string {
    const [operator, operand] = Object.entries(valuePattern || {})[0] || ["", ""];
    const printed = typeof operand === "string" ? `"${operand}"` : JSON.stringify(operand);
    return `${operator} ${printed}${valuePattern?.caseInsensitive ? " (case-insensitive)" : ""}`;
  }

  private static headerValues(request: LoggedRequest, name: string): Values {
    const key = Object.keys(request.headers || {}).find(header => header.toLowerCase() === name.toLowerCase());
    return key === undefined ? undefined : NearMissDiff.toValues(request.headers[key]);
  }

  private static toValues(value: string | string[] | undefined): Values {
    if (value === undefined || value === null) {
      return undefined;
    }
    return Array.isArray(value) ? value : [value];
  }

  private static is(matches: boolean): DiffStatus {
    return matches ? "match" : "mismatch";
  }

  private static not(status: DiffStatus): DiffStatus {
    return status === "unknown" ? status : status === "match" ? "mismatch" : "match";
  }
}
