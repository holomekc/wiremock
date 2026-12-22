import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";

/** HTTP method in its colour. For a select use class="wmField wmMethod" and [attr.data-method]. */
@Component({
  selector: "wm-method",
  template: "{{ method() }}",
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: "wmMethod", "[attr.data-method]": "method()" },
})
export class MethodComponent {
  readonly value = input<string>();
  protected readonly method = computed(() => (this.value() ?? "ANY").toUpperCase());
}
