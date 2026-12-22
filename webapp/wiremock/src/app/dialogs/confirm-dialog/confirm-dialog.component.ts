import { Component, inject, ChangeDetectionStrategy } from "@angular/core";
import { NgbActiveModal, NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { from, Observable } from "rxjs";
import { filter, map } from "rxjs/operators";

export interface ConfirmDialogOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
}

@Component({
  selector: "wm-confirm-dialog",
  templateUrl: "./confirm-dialog.component.html",
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class ConfirmDialogComponent {
  activeModal = inject(NgbActiveModal);

  title!: string;
  message!: string;
  confirmLabel = "Delete";
  cancelLabel = "Cancel";

  /**
   * Opens the confirmation dialog. The returned observable emits once if the user confirms and completes without
   * emitting if the dialog is cancelled or dismissed (Cancel, close icon, Escape, backdrop).
   */
  static open(modalService: NgbModal, options: ConfirmDialogOptions): Observable<void> {
    const dialog = modalService.open(ConfirmDialogComponent);
    const instance = dialog.componentInstance as ConfirmDialogComponent;
    instance.title = options.title;
    instance.message = options.message;
    instance.confirmLabel = options.confirmLabel ?? instance.confirmLabel;
    instance.cancelLabel = options.cancelLabel ?? instance.cancelLabel;

    return from(
      dialog.result.then(
        () => true,
        () => false
      )
    ).pipe(
      filter(confirmed => confirmed),
      map(() => undefined)
    );
  }
}
