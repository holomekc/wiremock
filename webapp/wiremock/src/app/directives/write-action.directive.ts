import {
  AfterViewChecked,
  ChangeDetectorRef,
  DestroyRef,
  Directive,
  ElementRef,
  HostBinding,
  inject,
  Input,
  OnInit,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { LoginService } from "../services/login.service";

/**
 * Marks a control that changes WireMock (create/edit/delete/reset/record/upload ...). For READ_ONLY users it is
 * disabled (default) or hidden (wmWriteActionMode="hide"). The AuthInterceptor blocks such requests as well.
 *
 * Can be combined with an own [disabled] binding: for READ_ONLY users the element stays disabled anyway.
 */
@Directive({
  selector: "[wmWriteAction]",
})
export class WriteActionDirective implements OnInit, AfterViewChecked {
  private readonly loginService = inject(LoginService);
  private readonly element: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  @Input() wmWriteActionMode: "disable" | "hide" = "disable";

  readOnly = false;

  @HostBinding("class.wm-read-only") get readOnlyClass() {
    return this.readOnly;
  }

  @HostBinding("class.disabled") get disabledClass() {
    return this.readOnly && !this.supportsDisabled();
  }

  @HostBinding("class.d-none") get hidden() {
    return this.readOnly && this.wmWriteActionMode === "hide";
  }

  @HostBinding("attr.aria-disabled") get ariaDisabled() {
    return this.readOnly ? "true" : null;
  }

  private originalTitle: string | null = null;

  @HostBinding("attr.title") get title() {
    return this.readOnly ? "Not allowed for read-only users" : this.originalTitle;
  }

  ngOnInit() {
    this.originalTitle = this.element.nativeElement.getAttribute("title");
    // capture phase: runs before the (click) handlers of the host template
    const swallowClick = (event: Event) => {
      if (this.readOnly) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    this.element.nativeElement.addEventListener("click", swallowClick, true);
    this.destroyRef.onDestroy(() => this.element.nativeElement.removeEventListener("click", swallowClick, true));

    this.loginService.state$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.readOnly = this.loginService.isReadOnly();
      this.applyDisabled();
      this.changeDetector.markForCheck();
    });
  }

  // runs after the host template updated its own bindings, e.g. [disabled]="!activeItem"
  ngAfterViewChecked() {
    this.applyDisabled();
  }

  private applyDisabled() {
    const element = this.element.nativeElement as HTMLElement & { disabled?: boolean };
    if (this.readOnly && this.supportsDisabled()) {
      element.disabled = true;
    }
  }

  private supportsDisabled(): boolean {
    return "disabled" in this.element.nativeElement;
  }
}
