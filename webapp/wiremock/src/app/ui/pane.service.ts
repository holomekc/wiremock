import { Location } from "@angular/common";
import { inject, Injectable, signal } from "@angular/core";

const WIDTH_KEY = "wm.list.width";
const HIDDEN_KEY = "wm.list.hidden";

/** Same width as the phone mixin in variables.scss. */
const PHONE_QUERY = "(max-width: 699.98px)";

/**
 * What an entry of the browser history shows on a phone. "list": the detail, with an own entry for the list below it.
 * "link": the detail a link led to, so Back returns to the page with the link. false: the list.
 */
export type DetailMark = "list" | "link" | false;

interface HistoryState {
  wmDetail?: DetailMark;
  /** Set by the router, 1 for the first page of the app. */
  navigationId?: number;
}

/** State of the list and detail panes, shared by the layout and the head of the detail. */
@Injectable({ providedIn: "root" })
export class PaneService {
  static readonly MIN_WIDTH = 240;
  static readonly MAX_WIDTH = 620;
  static readonly DEFAULT_WIDTH = 330;

  private readonly location = inject(Location);
  private readonly widthState = signal(PaneService.storedWidth());
  private readonly hiddenState = signal(localStorage.getItem(HIDDEN_KEY) === "true");
  private readonly openState = signal(false);

  /** Width of the list in px. */
  readonly width = this.widthState.asReadonly();
  /** The list is hidden, so the detail has the whole width. No effect on a phone. */
  readonly listHidden = this.hiddenState.asReadonly();
  /** Phone only: shows the detail instead of the list. */
  readonly detailOpen = this.openState.asReadonly();

  constructor() {
    this.location.subscribe(event => {
      if (this.isPhone()) {
        this.openState.set(!!(event.state as HistoryState | null)?.wmDetail);
      }
    });
  }

  resize(width: number) {
    this.widthState.set(PaneService.clamp(width));
  }

  /** Separate from resize, so dragging does not write on every move. */
  saveWidth() {
    localStorage.setItem(WIDTH_KEY, String(this.width()));
  }

  toggleList() {
    this.hiddenState.update(hidden => !hidden);
    localStorage.setItem(HIDDEN_KEY, String(this.listHidden()));
  }

  /**
   * Shows the detail. On a phone the browser history gets an entry, so the system Back button returns to the list.
   * @param ready the entry is added after it, for a navigation that must change the entry of the list
   */
  openDetail(ready?: Promise<unknown>) {
    const wasOpen = this.detailOpen();
    this.openState.set(true);
    if (wasOpen || !this.isPhone()) {
      return;
    }
    if (ready) {
      ready.then(() => this.detailOpen() && this.addDetailEntry());
    } else {
      this.addDetailEntry();
    }
  }

  /** Same as the system Back button, if that leads to the list. */
  closeDetail() {
    const mark = this.isPhone() && this.detailOpen() && this.historyState().wmDetail;
    this.openState.set(false);
    if (mark === "list") {
      this.location.back();
    } else if (mark === "link") {
      this.markEntry(false);
    }
  }

  /** Sets what a page shows at its start or after its link changed. The history entry of a phone knows it. */
  restoreDetail(linked: boolean) {
    const { wmDetail, navigationId } = this.historyState();
    if (!linked || !this.isPhone() || wmDetail !== undefined) {
      this.openState.set(linked && (!this.isPhone() || !!wmDetail));
      return;
    }
    this.openState.set(true);
    if (navigationId === 1) {
      // Nothing of the app is below a link from outside
      this.addDetailEntry();
    } else {
      this.markEntry("link");
    }
  }

  /** State for a navigation that replaces the entry and keeps what it shows. */
  entryState(): { wmDetail: DetailMark } {
    return { wmDetail: this.historyState().wmDetail ?? false };
  }

  private addDetailEntry() {
    this.markEntry(false);
    this.location.go(this.location.path(true), "", { ...this.historyState(), wmDetail: "list" });
  }

  private markEntry(wmDetail: DetailMark) {
    this.location.replaceState(this.location.path(true), "", { ...this.historyState(), wmDetail });
  }

  private historyState(): HistoryState {
    return (this.location.getState() as HistoryState | null) ?? {};
  }

  isPhone(): boolean {
    return window.matchMedia(PHONE_QUERY).matches;
  }

  private static storedWidth(): number {
    const width = Number(localStorage.getItem(WIDTH_KEY));
    return width ? PaneService.clamp(width) : PaneService.DEFAULT_WIDTH;
  }

  private static clamp(width: number): number {
    return Math.round(Math.min(PaneService.MAX_WIDTH, Math.max(PaneService.MIN_WIDTH, width)));
  }
}
