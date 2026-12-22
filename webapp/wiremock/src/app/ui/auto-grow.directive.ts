import {
  AfterViewInit,
  booleanAttribute,
  Directive,
  DoCheck,
  ElementRef,
  inject,
  input,
  OnDestroy,
} from "@angular/core";

const LONG = 55;
const LINE_BREAKS = /[\r\n]+/g;

/** Text field that is as high as its text, so nothing is ever cut or scrolls sideways. */
@Directive({
  selector: "textarea[wmAutoGrow]",
  host: { rows: "1", spellcheck: "false", "(input)": "grow()", "(keydown.enter)": "onEnter($event)" },
})
export class AutoGrowDirective implements AfterViewInit, DoCheck, OnDestroy {
  private readonly element = inject<ElementRef<HTMLTextAreaElement>>(ElementRef).nativeElement;
  private value?: string;
  private width = 0;

  /** The text wraps, but has no line breaks. */
  readonly singleLine = input(false, { transform: booleanAttribute });

  // another width wraps the text at other places
  private readonly observer = new ResizeObserver(() => {
    if (this.element.offsetWidth !== this.width) {
      this.grow();
    }
  });

  constructor() {
    // capture: before the handlers of the owner
    this.element.addEventListener("input", () => this.singleLine() && this.removeLineBreaks(), { capture: true });
  }

  ngAfterViewInit() {
    this.observer.observe(this.element);
  }

  // the text can also change through a binding
  ngDoCheck() {
    if (this.element.value !== this.value) {
      this.grow();
    }
  }

  ngOnDestroy() {
    this.observer.disconnect();
  }

  protected grow() {
    const element = this.element;
    this.value = element.value;
    this.width = element.offsetWidth;
    element.classList.toggle("wmLong", this.value.length > LONG);
    element.style.height = "auto";
    element.style.height = element.scrollHeight + element.offsetHeight - element.clientHeight + "px";
  }

  private removeLineBreaks() {
    const { value, selectionStart } = this.element;
    const line = value.replace(LINE_BREAKS, "");
    if (line !== value) {
      const cursor = value.substring(0, selectionStart).replace(LINE_BREAKS, "").length;
      this.element.value = line;
      this.element.setSelectionRange(cursor, cursor);
    }
  }

  protected onEnter(event: Event) {
    if (this.singleLine()) {
      event.preventDefault();
    }
  }
}
