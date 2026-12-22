import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from "@angular/core";
import { Scenario } from "../../model/wiremock/scenario";
import { pathParts } from "../../ui/path-parts";
import { PanZoomDirective, ZOOM_STEP } from "./pan-zoom.directive";
import { DiagramEdge, DiagramNode, diagramOf, layoutOf, MappingLink, Point, SIZE } from "./state-diagram";

/** States of a scenario as cards, and the mappings that change the state as arrows. */
@Component({
  selector: "wm-state-machine",
  templateUrl: "./state-machine.component.html",
  styleUrls: ["./state-machine.component.scss"],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false,
  hostDirectives: [PanZoomDirective],
  host: {
    role: "group",
    "aria-label": "Diagram",
    "[style.--wm-title-height.px]": "SIZE.title",
    "[style.--wm-link-height.px]": "SIZE.link",
  },
})
export class StateMachineComponent {
  protected readonly SIZE = SIZE;
  protected readonly ZOOM_STEP = ZOOM_STEP;
  protected readonly pathParts = pathParts;
  protected readonly panZoom = inject(PanZoomDirective);

  readonly scenario = input.required<Scenario>();
  readonly stateChange = output<string>();

  private readonly name = computed(() => this.scenario().name);
  private readonly layout = computed(() => layoutOf(this.scenario()));
  /** How far the user moved the cards of this scenario. */
  private readonly moved = linkedSignal<string, ReadonlyMap<string, Point>>({
    source: this.name,
    computation: () => new Map(),
  });
  protected readonly diagram = computed(() => diagramOf(this.layout(), this.moved()));

  /** The card or arrow under the pointer or with the focus. */
  protected readonly active = signal<string | undefined>(undefined);

  constructor() {
    this.panZoom.content = () => {
      const { nodes, bounds } = this.diagram();
      return { bounds, focus: nodes.find(node => node.state === this.scenario().state) ?? nodes[0] };
    };
    effect(() => {
      this.name();
      untracked(() => this.panZoom.fit());
    });
  }

  /** What can happen in the current state. */
  protected isNext({ from }: DiagramEdge) {
    return from.state === undefined || from.state === this.scenario().state;
  }

  protected isActive({ id, from, to }: DiagramEdge) {
    const active = this.active();
    return active === id || active === from.key || active === to.key;
  }

  protected titleOf({ stub: { name, method, url } }: MappingLink) {
    return (name ? name + "\n" : "") + `${method ?? "ANY"} ${url}`;
  }

  protected startDrag({ key }: DiagramNode) {
    this.panZoom.drag = (dx, dy) =>
      this.moved.update(moved => {
        const { x, y } = moved.get(key) ?? { x: 0, y: 0 };
        return new Map(moved).set(key, { x: x + dx, y: y + dy });
      });
  }
}
