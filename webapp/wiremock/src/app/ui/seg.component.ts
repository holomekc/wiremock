import { ChangeDetectionStrategy, Component, computed, input, model } from "@angular/core";

export interface SegOption<T extends string = string> {
  value: T;
  label: string;
}

/** Selects one of a few values. */
@Component({
  selector: "wm-seg",
  template: `<div class="wmSeg" role="group" [attr.aria-label]="label()">
    @for (option of normalized(); track option.value) {
      <button
        type="button"
        [class.wmOn]="option.value === value()"
        [attr.aria-pressed]="option.value === value()"
        (click)="value.set(option.value)">
        {{ option.label }}
      </button>
    }
  </div>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SegComponent<T extends string = string> {
  readonly label = input.required<string>();
  readonly options = input.required<readonly (T | SegOption<T>)[]>();
  readonly value = model<T>();

  protected readonly normalized = computed(() =>
    this.options().map(option => (typeof option === "string" ? { value: option, label: option } : option))
  );
}
