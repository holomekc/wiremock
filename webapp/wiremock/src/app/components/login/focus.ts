import { afterNextRender, ElementRef, inject, Injector } from "@angular/core";

/** @return focuses the first match in the component as soon as it is rendered; text in a field gets selected */
export const injectFocus = (): ((selector: string) => void) => {
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const injector = inject(Injector);
  return selector =>
    afterNextRender(
      () => {
        const element = host.querySelector<HTMLElement>(selector);
        element?.focus();
        if (element instanceof HTMLInputElement) {
          element.select();
        }
      },
      { injector }
    );
};
