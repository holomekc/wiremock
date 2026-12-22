import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { FontAwesomeModule } from "@fortawesome/angular-fontawesome";
import { WriteActionDirective } from "../directives/write-action.directive";
import { ItemFlags, ItemSummary } from "../model/wiremock/item-summary";
import { MethodComponent } from "./method.component";
import { pathParts } from "./path-parts";
import { SwitchDirective } from "./switch.directive";

/** Content of a row in the tree and the list. The surrounding li.wmListItem handles selection. */
@Component({
  selector: "wm-list-row",
  imports: [FontAwesomeModule, MethodComponent, SwitchDirective, WriteActionDirective],
  templateUrl: "./list-row.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ListRowComponent {
  readonly summary = input.required<ItemSummary>();
  readonly flags = input<ItemFlags>({});
  /** State of the proxy switch. Undefined for items without a proxy. */
  readonly proxy = input<boolean>();
  /** The switch is in the tab order. */
  readonly focusable = input(true);
  readonly proxyChange = output<boolean>();

  protected readonly path = computed(() => pathParts(this.summary().url));
  protected readonly hasFlags = computed(() => Object.keys(this.flags()).length > 0);
}
