import { Injectable, signal } from "@angular/core";

const WIDTH_KEY = "wm.list.width";
const HIDDEN_KEY = "wm.list.hidden";

/** Same width as the phone mixin in variables.scss. */
const PHONE_QUERY = "(max-width: 699.98px)";

/** State of the list and detail panes, shared by the layout and the head of the detail. */
@Injectable({ providedIn: "root" })
export class PaneService {
  static readonly MIN_WIDTH = 240;
  static readonly MAX_WIDTH = 620;
  static readonly DEFAULT_WIDTH = 330;

  private readonly widthState = signal(PaneService.storedWidth());
  private readonly hiddenState = signal(localStorage.getItem(HIDDEN_KEY) === "true");
  private readonly openState = signal(false);

  /** Width of the list in px. */
  readonly width = this.widthState.asReadonly();
  /** The list is hidden, so the detail has the whole width. No effect on a phone. */
  readonly listHidden = this.hiddenState.asReadonly();
  /** Phone only: shows the detail instead of the list. */
  readonly detailOpen = this.openState.asReadonly();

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

  openDetail() {
    this.openState.set(true);
  }

  closeDetail() {
    this.openState.set(false);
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
