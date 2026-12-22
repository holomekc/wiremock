import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  inject,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  Output,
} from "@angular/core";
import { Scenario } from "../../model/wiremock/scenario";
import { pathParts } from "../../ui/path-parts";
import { Diagram, DiagramNode, diagramOf, LABEL, moveNode, NODE, Point } from "./state-diagram";

const MIN_SCALE = 0.25;
const MAX_SCALE = 2;
/** Smaller is not readable. The diagram then starts at the current state and is moved. */
const MIN_FIT = 0.85;
const PADDING = 12;
/** Movement in px that turns a click into a move. */
const THRESHOLD = 4;
const KEY_STEP = 40;

/** States and mappings of a scenario. Drag to move, wheel, two fingers or keys to move and zoom. */
@Component({
  selector: "wm-state-machine",
  templateUrl: "./state-machine.component.html",
  styleUrls: ["./state-machine.component.scss"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  host: {
    tabindex: "0",
    role: "group",
    "aria-label": "Diagram",
    "(pointerdown)": "onPointerDown($event)",
    "(pointermove)": "onPointerMove($event)",
    "(pointerup)": "onPointerEnd($event)",
    "(pointercancel)": "onPointerEnd($event)",
    "(wheel)": "onWheel($event)",
    "(keydown)": "onKeydown($event)",
    "(focusin)": "reveal($event)",
  },
})
export class StateMachineComponent implements OnChanges, AfterViewInit, OnDestroy {
  protected readonly NODE = NODE;
  protected readonly LABEL = LABEL;
  protected readonly pathParts = pathParts;

  @Input({ required: true }) scenario!: Scenario;
  @Output() stateChange = new EventEmitter<string>();

  diagram?: Diagram;
  view = { x: 0, y: 0, scale: 1 };

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly zone = inject(NgZone);
  private readonly observer = new ResizeObserver(() => this.zone.run(() => this.onResize()));

  private shown?: string;
  private fitted = false;
  /** How far the user moved a state. */
  private readonly moved = new Map<string, Point>();

  protected dragged?: DiagramNode;
  private readonly pointers = new Map<number, Point>();
  private moving = false;

  ngOnChanges() {
    if (this.shown !== this.scenario.name) {
      this.shown = this.scenario.name;
      this.moved.clear();
      this.fitted = false;
    }
    this.diagram = diagramOf(this.scenario);
    for (const node of this.diagram.nodes) {
      const by = this.moved.get(node.key);
      if (by) {
        moveNode(this.diagram, node, by.x, by.y);
      }
    }
    // the objects of the previous diagram are gone
    this.dragged = this.diagram.nodes.find(node => node.key === this.dragged?.key);
    if (!this.fitted) {
      this.fit();
    }
  }

  ngAfterViewInit() {
    this.observer.observe(this.host);
  }

  ngOnDestroy() {
    this.observer.disconnect();
  }

  private onResize() {
    if (!this.fitted) {
      this.fit();
    }
  }

  /** Shows the whole diagram, or the current state if that would be too small to read. */
  fit() {
    const { clientWidth: width, clientHeight: height } = this.host;
    const diagram = this.diagram;
    if (!diagram || width === 0 || height === 0) {
      return;
    }
    const whole = Math.min((width - 2 * PADDING) / diagram.width, (height - 2 * PADDING) / diagram.height);
    const scale = Math.min(1, Math.max(MIN_FIT, whole));
    const current = diagram.nodes.find(node => node.state === this.scenario.state) ?? diagram.nodes[0];
    const start = (size: number, content: number, centre: number) =>
      content * scale <= size - 2 * PADDING
        ? (size - content * scale) / 2
        : Math.min(PADDING, Math.max(size - PADDING - content * scale, size / 2 - centre * scale));
    this.view = {
      x: start(width, diagram.width, current.x),
      y: start(height, diagram.height, current.y),
      scale,
    };
    this.fitted = true;
  }

  /** Zooms around a point of the area, by default its centre. */
  zoom(factor: number, x = this.host.clientWidth / 2, y = this.host.clientHeight / 2) {
    const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, this.view.scale * factor));
    const change = scale / this.view.scale;
    this.view = { x: x - (x - this.view.x) * change, y: y - (y - this.view.y) * change, scale };
  }

  private pan(dx: number, dy: number) {
    this.view = { ...this.view, x: this.view.x + dx, y: this.view.y + dy };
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
    if (!this.moving) {
      if (Math.hypot(dx, dy) < THRESHOLD) {
        return;
      }
      this.moving = true;
    }
    // from now on it is no click on a link any more
    this.host.setPointerCapture(event.pointerId);

    const other = [...this.pointers].find(([id]) => id !== event.pointerId)?.[1];
    this.pointers.set(event.pointerId, next);
    if (other) {
      const area = this.host.getBoundingClientRect();
      const distance = (point: Point) => Math.max(1, Math.hypot(point.x - other.x, point.y - other.y));
      this.pan(dx / 2, dy / 2);
      this.zoom(distance(next) / distance(last), (next.x + other.x) / 2 - area.left, (next.y + other.y) / 2 - area.top);
    } else if (this.dragged) {
      this.drag(this.dragged, dx / this.view.scale, dy / this.view.scale);
    } else {
      this.pan(dx, dy);
    }
  }

  private drag(node: DiagramNode, dx: number, dy: number) {
    const by = this.moved.get(node.key) ?? { x: 0, y: 0 };
    this.moved.set(node.key, { x: by.x + dx, y: by.y + dy });
    moveNode(this.diagram!, node, dx, dy);
  }

  protected onPointerEnd(event: PointerEvent) {
    this.pointers.delete(event.pointerId);
    this.dragged = undefined;
    if (this.pointers.size === 0) {
      this.moving = false;
    }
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
      "+": () => this.zoom(1.25),
      "-": () => this.zoom(1 / 1.25),
      "0": () => this.fit(),
    };
    const action = actions[event.key];
    if (action) {
      event.preventDefault();
      action();
    }
  }

  /** Moves the focused link into view. The browser would scroll the area instead. */
  protected reveal(event: FocusEvent) {
    const element = event.target as HTMLElement;
    this.host.scrollTo(0, 0);
    if (!element.closest(".wmStage") || !element.matches(":focus-visible")) {
      return;
    }
    const area = this.host.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    const by = (start: number, end: number, areaStart: number, areaEnd: number) =>
      start < areaStart ? areaStart - start + PADDING : end > areaEnd ? areaEnd - end - PADDING : 0;
    this.pan(by(box.left, box.right, area.left, area.right), by(box.top, box.bottom, area.top, area.bottom));
  }
}
