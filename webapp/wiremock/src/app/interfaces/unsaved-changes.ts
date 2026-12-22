import { Observable } from "rxjs";

/** A page with edits that are not saved yet. The layout and the router ask it before they leave the item. */
export interface UnsavedChanges {
  /** Something would get lost. */
  readonly dirty: boolean;
  /** Shows an item that is not in the list, e.g. a new one. */
  readonly detached: boolean;
  /** Asks the user. True when the edits may go, they are discarded then. */
  confirmLeave(): Observable<boolean>;
}
