import { Directive, input, output } from "@angular/core";

/**
 * On/off switch. It only reports the wanted state; the owner sets checked, for example after the server accepted it.
 * Works with wmWriteAction.
 */
@Directive({
  selector: "button[wmSwitch]",
  host: {
    type: "button",
    role: "switch",
    class: "wmSwitch",
    "[attr.aria-checked]": "checked()",
    "(click)": "checkedChange.emit(!checked())",
  },
})
export class SwitchDirective {
  readonly checked = input(false);
  readonly checkedChange = output<boolean>();
}
