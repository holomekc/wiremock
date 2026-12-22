import { DestroyRef, Directive, ElementRef, inject, signal } from "@angular/core";
import { Box, Point } from "./state-diagram";

/** Where the content is shown: scaled, then moved by x and y. */
interface View extends Point {
  scale: number;
}

/** What fit() shows. If all of it would be too small to read, the focus is in view. */
export interface PanZoomContent {
  bounds: Box;
  focus: Point;
}

const MIN_SCALE = 0.25;
const MAX_SCALE = 2;
/** Smaller is not readable. */
const MIN_FIT = 0.85;
const PADDING = 12;
/** Space for the buttons below the content. */
const TOOLBAR = 44;
/** Movement in px that turns a click into a move. */
const THRESHOLD = 4;
const KEY_STEP = 40;
export const ZOOM_STEP = 1.25;

/** Moves and zooms the content of an area: drag, wheel, two fingers or keys. The host applies the view to its content. */
@Directive({
  host: {
    tabindex: "0",
    "(pointerdown)": "onPointerDown($event)",
    "(pointermove)": "onPointerMove($event)",
    "(pointerup)": "onPointerEnd($event)",
    "(pointercancel)": "onPointerEnd($event)",
    "(wheel)": "onWheel($event)",
    "(keydown)": "onKeydown($event)",
    "(focusin)": "reveal($event)",
  },
})
export class PanZoomDirective {
  readonly view = signal<View>({ x: 0, y: 0, scale: 1 });

  /** Set by the host. */
  content?: () => PanZoomContent;
  /** Set on pointerdown to move something in the content instead, until the pointer is up. */
  drag?: (dx: number, dy: number) => void;

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly pointers = new Map<number, Point>();
  private moving = false;
  /** The user did not move or zoom since the last fit. */
  private fitted = true;

  constructor() {
    const observer = new ResizeObserver(() => {
      if (this.fitted) {
        this.fit();
      }
    });
    observer.observe(this.host);
    inject(DestroyRef).onDestroy(() => observer.disconnect());
  }

  fit() {
    this.fitted = true;
    const { clientWidth: width, clientHeight: height } = this.host;
    if (!this.content || width === 0 || height === 0) {
      return;
    }
    const { bounds, focus } = this.content();
    const [roomX, roomY] = [width - 2 * PADDING, height - 2 * PADDING - TOOLBAR];
    const scale = Math.min(1, Math.max(MIN_FIT, Math.min(roomX / bounds.width, roomY / bounds.height)));
    /** In the middle, or towards the focus as far as there is something hidden. */
    const start = (room: number, size: number, centre: number, focused: number) => {
      const hidden = Math.max(0, size * scale - room) / 2;
      return PADDING + room / 2 - centre * scale + Math.min(hidden, Math.max(-hidden, (centre - focused) * scale));
    };
    this.view.set({
      x: start(roomX, bounds.width, bounds.x, focus.x),
      y: start(roomY, bounds.height, bounds.y, focus.y),
      scale,
    });
  }

  /** Zooms around a point of the area, by default its centre. */
  zoom(factor: number, x = this.host.clientWidth / 2, y = this.host.clientHeight / 2) {
    this.fitted = false;
    this.view.update(view => {
      const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, view.scale * factor));
      const change = scale / view.scale;
      return { x: x - (x - view.x) * change, y: y - (y - view.y) * change, scale };
    });
  }

  private pan(dx: number, dy: number) {
    this.fitted = false;
    this.view.update(view => ({ ...view, x: view.x + dx, y: view.y + dy }));
  }

  protected onPointerDown(event: PointerEvent) {
    if (event.button === 0) {
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }
  }

  protected onPointerMove(event: PointerEvent) {
    const last = this.pointers.get(event.pointerId);
    if (!last) {
      return;
    }
    const next = { x: event.clientX, y: event.clientY };
    const dx = next.x - last.x;
    const dy = next.y - last.y;
    if (!this.moving && Math.hypot(dx, dy) < THRESHOLD) {
      return;
    }
    this.moving = true;
    // from now on it is no click on a link any more
    this.host.setPointerCapture(event.pointerId);

    const other = [...this.pointers].find(([id]) => id !== event.pointerId)?.[1];
    this.pointers.set(event.pointerId, next);
    if (other) {
      const area = this.host.getBoundingClientRect();
      const distance = (point: Point) => Math.max(1, Math.hypot(point.x - other.x, point.y - other.y));
      this.pan(dx / 2, dy / 2);
      this.zoom(distance(next) / distance(last), (next.x + other.x) / 2 - area.left, (next.y + other.y) / 2 - area.top);
    } else if (this.drag) {
      const { scale } = this.view();
      this.drag(dx / scale, dy / scale);
    } else {
      this.pan(dx, dy);
    }
  }

  protected onPointerEnd(event: PointerEvent) {
    this.pointers.delete(event.pointerId);
    this.drag = undefined;
    this.moving &&= this.pointers.size > 0;
  }

  protected onWheel(event: WheelEvent) {
    event.preventDefault();
    if (event.ctrlKey || event.metaKey) {
      const area = this.host.getBoundingClientRect();
      this.zoom(Math.exp(-event.deltaY / 300), event.clientX - area.left, event.clientY - area.top);
    } else {
      this.pan(-event.deltaX, -event.deltaY);
    }
  }

  protected onKeydown(event: KeyboardEvent) {
    if (event.target !== this.host || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    const actions: Record<string, () => void> = {
      ArrowLeft: () => this.pan(KEY_STEP, 0),
      ArrowRight: () => this.pan(-KEY_STEP, 0),
      ArrowUp: () => this.pan(0, KEY_STEP),
      ArrowDown: () => this.pan(0, -KEY_STEP),
      "+": () => this.zoom(ZOOM_STEP),
      "-": () => this.zoom(1 / ZOOM_STEP),
      "0": () => this.fit(),
    };
    const action = actions[event.key];
    if (action) {
      event.preventDefault();
      action();
    }
  }

  /** Moves the focused element into view. The browser would scroll the area instead. */
  protected reveal(event: FocusEvent) {
    this.host.scrollTo(0, 0);
    const element = event.target as HTMLElement;
    if (element === this.host || !element.matches(":focus-visible")) {
      return;
    }
    const area = this.host.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    const by = (start: number, end: number, areaStart: number, areaEnd: number) =>
      start < areaStart ? areaStart - start + PADDING : end > areaEnd ? areaEnd - end - PADDING : 0;
    this.pan(by(box.left, box.right, area.left, area.right), by(box.top, box.bottom, area.top, area.bottom));
  }
}
