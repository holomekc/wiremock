import { Component, ChangeDetectionStrategy } from "@angular/core";
import { NgbActiveModal, NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { from, Observable } from "rxjs";
import { filter, map } from "rxjs/operators";

@Component({
  selector: "wm-file-name",
  templateUrl: "./file-name.component.html",
  styleUrl: "./file-name.component.scss",
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class FileNameComponent {
  fileName!: string;
  confirmLabel = "Upload";

  constructor(public activeModal: NgbActiveModal) {}

  /**
   * Asks for a file name, prefilled with the given one. The returned observable emits the chosen name once and
   * completes without emitting if the dialog is cancelled or dismissed (Cancel, close icon, Escape, backdrop).
   */
  static open(modalService: NgbModal, fileName?: string, confirmLabel?: string): Observable<string> {
    const dialog = modalService.open(FileNameComponent);
    const instance = dialog.componentInstance as FileNameComponent;
    instance.fileName = fileName as string;
    instance.confirmLabel = confirmLabel ?? instance.confirmLabel;

    return from(
      (dialog.result as Promise<string>).then(
        name => ({ name }),
        () => undefined
      )
    ).pipe(
      filter(chosen => chosen !== undefined),
      map(chosen => chosen!.name)
    );
  }
}
