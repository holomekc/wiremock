import { WebSocketMessage } from "../../services/web-socket.service";
import { StubMapping } from "../../model/wiremock/stub-mapping";

/**
 * Merges the mappings events of one refresh round into the work to do: either a full reload or
 * the ids to (re)load and the ids to drop.
 */
export class MappingChanges {
  /** Above this many changed mappings one full reload is cheaper than single requests. */
  static readonly MAX_TARGETED = 50;

  private constructor(
    readonly full: boolean,
    readonly upserts: Set<string> = new Set(),
    readonly removals: Set<string> = new Set()
  ) {}

  static full(): MappingChanges {
    return new MappingChanges(true);
  }

  static merge(messages: WebSocketMessage[]): MappingChanges {
    const upserts = new Set<string>();
    const removals = new Set<string>();

    for (const message of messages) {
      const ids = message.ids ?? [];
      if (ids.length === 0) {
        return MappingChanges.full();
      }
      if (message.action === "add" || message.action === "edit") {
        ids.forEach(id => {
          removals.delete(id);
          upserts.add(id);
        });
      } else if (message.action === "remove") {
        ids.forEach(id => {
          upserts.delete(id);
          removals.add(id);
        });
      } else {
        return MappingChanges.full();
      }
    }

    if (upserts.size + removals.size > MappingChanges.MAX_TARGETED) {
      return MappingChanges.full();
    }
    return new MappingChanges(false, upserts, removals);
  }

  /**
   * Returns a new list: removed mappings dropped, loaded ones replaced in place or, when new,
   * put first like the server lists the newest mappings first. Upserts missing in loaded are
   * dropped, they were removed in the meantime.
   */
  apply(current: StubMapping[], loaded: StubMapping[]): StubMapping[] {
    const loadedById = new Map(loaded.map(mapping => [mapping.getId(), mapping]));
    const known = new Set<string>();

    const kept: StubMapping[] = [];
    for (const mapping of current) {
      const id = mapping.getId();
      known.add(id);
      if (this.removals.has(id)) {
        continue;
      }
      if (this.upserts.has(id)) {
        const replacement = loadedById.get(id);
        if (replacement) {
          kept.push(replacement);
        }
        continue;
      }
      kept.push(mapping);
    }

    const added = loaded.filter(mapping => !known.has(mapping.getId()));
    return [...added, ...kept];
  }
}
