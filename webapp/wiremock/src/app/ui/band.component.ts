import { ChangeDetectionStrategy, Component, input } from "@angular/core";

/** Full-width band that starts a section and sticks to the top while scrolling. */
@Component({
  selector: "wm-band",
  template: `<h2>{{ heading() }}</h2>
    <ng-content></ng-content>
    <div class="wmBandActions"><ng-content select="[wmActions]"></ng-content></div>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { "[attr.data-tone]": "tone()" },
})
export class BandComponent {
  readonly heading = input.required<string>();
  /** Colour of the band, to find the two halves of a mapping or a request at a glance. */
  readonly tone = input<"request" | "response">();
}
