import { UtilService } from "../../services/util.service";
import { ensure, JsonPath, put, read, remove, StubJson } from "./json-tree";

export interface StubOptions {
  method: string;
  name: string;
  folder: string;
  comment: string;
  priority: number;
  persistent: boolean;
  scenarioName: string;
  requiredScenarioState: string;
  newScenarioState: string;
  status: number;
  bodyFileName: string;
  fixedDelayMilliseconds: number;
  proxyBaseUrl: string;
  proxyUrlPrefixToRemove: string;
}

interface Definition {
  path: JsonPath;
  type: "string" | "number" | "boolean";
  /** The field is always visible, so blank means unset. Others are blank after adding them, until they are removed. */
  blankIsUnset?: boolean;
}

const DEFINITIONS: Record<keyof StubOptions, Definition> = {
  method: { path: ["request", "method"], type: "string", blankIsUnset: true },
  name: { path: ["name"], type: "string", blankIsUnset: true },
  folder: { path: ["metadata", UtilService.WIREMOCK_GUI_KEY, UtilService.DIR_KEY], type: "string", blankIsUnset: true },
  comment: { path: ["metadata", UtilService.WIREMOCK_GUI_KEY, UtilService.COMMENT_KEY], type: "string" },
  priority: { path: ["priority"], type: "number" },
  persistent: { path: ["persistent"], type: "boolean" },
  scenarioName: { path: ["scenarioName"], type: "string" },
  requiredScenarioState: { path: ["requiredScenarioState"], type: "string", blankIsUnset: true },
  newScenarioState: { path: ["newScenarioState"], type: "string", blankIsUnset: true },
  status: { path: ["response", "status"], type: "number" },
  bodyFileName: { path: ["response", "bodyFileName"], type: "string" },
  fixedDelayMilliseconds: { path: ["response", "fixedDelayMilliseconds"], type: "number" },
  proxyBaseUrl: { path: ["response", "proxyBaseUrl"], type: "string" },
  proxyUrlPrefixToRemove: { path: ["response", "proxyUrlPrefixToRemove"], type: "string" },
};

/** Undefined when the option is not set. */
export const getOption = <K extends keyof StubOptions>(stub: StubJson, key: K): StubOptions[K] | undefined => {
  const { path, type } = DEFINITIONS[key];
  const value = read(stub, path);
  return typeof value === type ? value : undefined;
};

/**
 * Sets an option, undefined removes it. Persistent is removed by false as well, a scenario name takes its states along.
 * Returns false and changes nothing when the value does not fit, e.g. NaN.
 */
export const setOption = <K extends keyof StubOptions>(
  stub: StubJson,
  key: K,
  value: StubOptions[K] | undefined
): boolean => {
  const { path, type, blankIsUnset } = DEFINITIONS[key];
  if (value !== undefined && value === read(stub, path)) {
    return true;
  }
  if (value === undefined || value === false || (value === "" && blankIsUnset)) {
    remove(stub, path);
    if (key === "scenarioName") {
      remove(stub, DEFINITIONS.requiredScenarioState.path);
      remove(stub, DEFINITIONS.newScenarioState.path);
    }
    return true;
  }
  if (typeof value !== type || (type === "number" && !Number.isInteger(value))) {
    return false;
  }
  const parent = ensure(stub, path.slice(0, -1));
  if (!parent) {
    return false;
  }
  put(parent, path[path.length - 1], value);
  return true;
};
