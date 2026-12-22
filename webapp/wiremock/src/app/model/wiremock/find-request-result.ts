import { LoggedRequest } from "./logged-request";

export class FindRequestResult {
  requests!: LoggedRequest[];
  /** meta.total: all matching requests in the journal, not only the loaded ones. */
  meta?: { total: number };
  requestJournalDisabled!: boolean;

  deserialize(unchecked: FindRequestResult): FindRequestResult {
    this.requests = [];
    unchecked.requests.forEach(request => {
      this.requests.push(new LoggedRequest().deserialize(request));
    });
    this.meta = unchecked.meta;
    this.requestJournalDisabled = unchecked.requestJournalDisabled;

    return this;
  }
}
