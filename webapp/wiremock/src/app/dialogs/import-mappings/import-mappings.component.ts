import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { NgbActiveModal, NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { from, Observable } from "rxjs";
import { filter, map } from "rxjs/operators";
import { ImportOptions, ImportPreview, MappingTransfer } from "../../model/wiremock/mapping-transfer";

/** Shows what an import file would change and asks for the import options. */
@Component({
  selector: "wm-import-mappings",
  templateUrl: "./import-mappings.component.html",
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class ImportMappingsComponent {
  private static MAX_LISTED_CONFLICTS = 10;

  fileName = "";
  preview: ImportPreview = { total: 0, conflicts: [], added: 0, notInImport: [] };
  conflictLabels: string[] = [];

  duplicatePolicy: ImportOptions["duplicatePolicy"] = "OVERWRITE";
  deleteAllNotInImport = false;

  activeModal = inject(NgbActiveModal);

  /**
   * Asks how to import the mappings of the file. The returned observable emits the chosen options once and completes
   * without emitting if the dialog is cancelled or dismissed (Cancel, close icon, Escape, backdrop).
   */
  static open(
    modalService: NgbModal,
    fileName: string,
    mappings: any[],
    existingIds: string[]
  ): Observable<ImportOptions> {
    const dialog = modalService.open(ImportMappingsComponent, { size: "lg" });
    (dialog.componentInstance as ImportMappingsComponent).init(fileName, mappings, existingIds);

    return from(
      (dialog.result as Promise<ImportOptions>).then(
        options => ({ options }),
        () => undefined
      )
    ).pipe(
      filter(chosen => chosen !== undefined),
      map(chosen => chosen!.options)
    );
  }

  init(fileName: string, mappings: any[], existingIds: string[]): void {
    this.fileName = fileName;
    this.preview = MappingTransfer.preview(mappings, existingIds);
    const conflicts = new Set(this.preview.conflicts);
    this.conflictLabels = mappings
      .filter(mapping => conflicts.has(MappingTransfer.idOf(mapping) as string))
      .map(mapping => ImportMappingsComponent.label(mapping));
  }

  get listedConflicts(): string[] {
    return this.conflictLabels.slice(0, ImportMappingsComponent.MAX_LISTED_CONFLICTS);
  }

  get unlistedConflicts(): number {
    return Math.max(0, this.conflictLabels.length - ImportMappingsComponent.MAX_LISTED_CONFLICTS);
  }

  import(): void {
    this.activeModal.close(<ImportOptions>{
      duplicatePolicy: this.duplicatePolicy,
      deleteAllNotInImport: this.deleteAllNotInImport,
    });
  }

  private static label(mapping: any): string {
    const request = mapping.request ?? {};
    return (
      mapping.name ??
      request.url ??
      request.urlPattern ??
      request.urlPath ??
      request.urlPathPattern ??
      request.urlPathTemplate ??
      MappingTransfer.idOf(mapping)
    );
  }
}
