import { ServeEvent } from "./serve-event";

export class GetServeEventsResult {
  requests!: ServeEvent[];
  /** meta.total: the whole journal, not only the loaded requests. */
  meta?: { total: number };
  requestJournalDisabled!: boolean;

  /** Reuses the known events that did not change, so a reload keeps the rendered rows. */
  deserialize(
    unchecked: GetServeEventsResult,
    known: ReadonlyMap<string, ServeEvent> = new Map()
  ): GetServeEventsResult {
    this.meta = unchecked.meta;
    this.requests = unchecked.requests.map(request => {
      const before = known.get(request.id);
      return before && GetServeEventsResult.isSame(before, request) ? before : new ServeEvent().deserialize(request);
    });
    this.requestJournalDisabled = unchecked.requestJournalDisabled;

    return this;
  }

  /** The server adds the timing only after it sent the response. */
  private static isSame(before: ServeEvent, now: ServeEvent): boolean {
    return before.timing?.totalTime === now.timing?.totalTime && before.response?.status === now.response?.status;
  }
}
