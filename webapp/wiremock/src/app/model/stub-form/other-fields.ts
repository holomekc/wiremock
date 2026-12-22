import { UtilService } from "../../services/util.service";
import { isObject, isUnset, StubJson } from "./json-tree";
import { getUrl } from "./request-form";
import { getBody, webhooks } from "./response-form";
import { getOption, StubOptions } from "./stub-options";

/** Names of the set fields the form has no row for. They can only be edited as JSON. */
export interface OtherFields {
  request: string[];
  response: string[];
  /** Fields of the mapping itself. */
  stub: string[];
}

const isSet = (value: unknown): boolean =>
  !isUnset(value) && !(typeof value === "object" && Object.keys(value).length === 0);

const OPTIONS = {
  stub: ["name", "priority", "persistent"],
  scenario: ["scenarioName", "requiredScenarioState", "newScenarioState"],
  request: ["method"],
  response: ["status", "bodyFileName", "fixedDelayMilliseconds", "proxyBaseUrl", "proxyUrlPrefixToRemove"],
} satisfies Record<string, (keyof StubOptions)[]>;

const shown = (stub: StubJson, options: (keyof StubOptions)[]): string[] =>
  options.filter(option => getOption(stub, option) !== undefined);

const names = (node: unknown, known: string[]): string[] =>
  isObject(node) ? Object.keys(node).filter(key => isSet(node[key]) && !known.includes(key)) : [];

const maps = (node: unknown, keys: string[]): string[] => (isObject(node) ? keys.filter(k => isObject(node[k])) : []);

const isGuiMetadata = (metadata: unknown): boolean =>
  isObject(metadata) &&
  names(metadata, [UtilService.WIREMOCK_GUI_KEY]).length === 0 &&
  names(metadata[UtilService.WIREMOCK_GUI_KEY], [UtilService.DIR_KEY, UtilService.COMMENT_KEY]).length === 0;

export const otherFields = (stub: StubJson): OtherFields => {
  const { request, response, serveEventListeners: listeners, metadata } = stub;
  const url = getUrl(stub).type;
  const body = getBody(stub)?.type;
  const transformers = response?.transformers;

  return {
    request: names(request, [
      ...shown(stub, OPTIONS.request),
      ...(url ? [url] : []),
      ...maps(request, ["headers", "queryParameters", "cookies"]),
      ...(Array.isArray(request?.bodyPatterns) ? ["bodyPatterns"] : []),
    ]),
    response: names(response, [
      ...shown(stub, OPTIONS.response),
      ...(body ? [body] : []),
      ...maps(response, ["headers", "additionalProxyRequestHeaders"]),
      ...(Array.isArray(transformers) && transformers.every(name => name === "response-template")
        ? ["transformers"]
        : []),
    ]),
    stub: names(stub, [
      "id",
      "uuid",
      ...shown(stub, OPTIONS.stub),
      ...(getOption(stub, "scenarioName") === undefined ? [] : shown(stub, OPTIONS.scenario)),
      ...maps(stub, ["request", "response"]),
      ...(Array.isArray(listeners) && webhooks(stub).length === listeners.length ? ["serveEventListeners"] : []),
      ...(isGuiMetadata(metadata) ? ["metadata"] : []),
    ]),
  };
};
