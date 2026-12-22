import { StubMapping } from "./stub-mapping";
import { Item } from "./item";
import { ItemSummary } from "./item-summary";
import { ProxyConfig } from "./proxy-config";

/** What a mapping does to its scenario. */
export interface Transition {
  /** Undefined: the mapping matches in every state. */
  from?: string;
  /** Same as from if the mapping leaves the state as it is. */
  to?: string;
  mapping: StubMapping;
}

const STARTED = "Started";

const count = (value: number, noun: string) => `${value} ${noun}${value === 1 ? "" : "s"}`;

export class Scenario implements Item {
  private _id!: string;
  private _name!: string;
  private _state!: string;
  private _mappings!: StubMapping[];
  private _possibleStates!: string[];

  get id(): string {
    return this._id;
  }

  get name(): string {
    return this._name;
  }

  get state(): string {
    return this._state;
  }

  get mappings(): StubMapping[] {
    return this._mappings;
  }

  get possibleStates(): string[] {
    return this._possibleStates;
  }

  get transitions(): Transition[] {
    return this._mappings.map(mapping => {
      const from = mapping.requiredScenarioState ?? undefined;
      return { from, to: mapping.newScenarioState ?? from, mapping };
    });
  }

  /** All states in the order the scenario runs through them. The server does not list a state no mapping names. */
  get states(): string[] {
    const known = new Set([...this._possibleStates, this._state]);
    const ordered = new Set<string>();
    const follow = (state: string | undefined) => {
      if (state === undefined || !known.has(state) || ordered.has(state)) {
        return;
      }
      ordered.add(state);
      this._mappings.filter(m => m.requiredScenarioState === state).forEach(m => follow(m.newScenarioState));
    };
    follow(STARTED);
    this._mappings.filter(m => !m.requiredScenarioState).forEach(m => follow(m.newScenarioState));
    [...known].sort().forEach(follow);
    return [...ordered];
  }

  hasFolderDefinition(): boolean {
    return false;
  }

  getFolderName(): string | undefined {
    return undefined;
  }

  public deserialize(unchecked: Scenario, proxyConfig?: ProxyConfig): Scenario {
    this._id = unchecked.id;
    this._name = unchecked.name;
    this._state = unchecked.state;
    this._possibleStates = unchecked.possibleStates;

    this._mappings = [];
    unchecked.mappings.forEach(uncheckedMapping => {
      this._mappings.push(new StubMapping().deserialize(uncheckedMapping, proxyConfig));
    });

    return this;
  }

  getCode(): string {
    return "";
  }

  getId(): string {
    return this.name;
  }

  getSubtitle(): string {
    return count(this._mappings.length, "mapping") + ", " + count(this.states.length, "state");
  }

  getSummary(): ItemSummary {
    return { text: this.name, note: this.state };
  }

  getTitle(): string {
    return this.name;
  }

  isProxy(): boolean {
    return false;
  }

  isProxyEnabled(): boolean {
    return false;
  }

  getBodyFileName(): string | undefined {
    return undefined;
  }

  hasFile(): boolean {
    return false;
  }

  isPersistent(): boolean {
    return false;
  }

  isHighPrio(): boolean {
    return false;
  }

  isLowPrio(): boolean {
    return false;
  }
}
