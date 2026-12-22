import { inject, Injectable } from "@angular/core";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { EMPTY, from, Observable, of } from "rxjs";
import { catchError, map, switchMap } from "rxjs/operators";
import { ConfirmDialogComponent, ConfirmDialogOptions } from "../../dialogs/confirm-dialog/confirm-dialog.component";
import { ImportMappingsComponent } from "../../dialogs/import-mappings/import-mappings.component";
import { ImportOptions, MappingTransfer } from "../../model/wiremock/mapping-transfer";
import { UtilService } from "../../services/util.service";
import { WiremockService } from "../../services/wiremock.service";
import { Message, MessageService, MessageType } from "../message/message.service";

const mappingsOf = (count: number): string => `${count} mapping${count === 1 ? "" : "s"}`;

/** The details of a WireMock admin error response ({"errors": [{title, detail}]}) or the plain message. */
export const serverError = (err: any): string => {
  const errors = err?.error?.errors;
  if (Array.isArray(errors) && errors.length > 0) {
    return errors.map((e: any) => [e.title, e.detail].filter(Boolean).join(": ")).join("\n");
  }
  if (typeof err?.error === "string" && err.error.length > 0) {
    return err.error;
  }
  return err?.message ?? String(err);
};

/** What can be done with all mappings: import, export, save, reset and remove. */
@Injectable({ providedIn: "root" })
export class MappingListActions {
  private readonly wiremockService = inject(WiremockService);
  private readonly messageService = inject(MessageService);
  private readonly modalService = inject(NgbModal);

  saveToFiles(): void {
    this.run(this.wiremockService.saveMappings(), "All mappings saved to files");
  }

  resetMappings(): void {
    this.confirmed(
      {
        title: "Reset mappings",
        message: "Reset the mappings to the ones in the mapping files? Mappings that only exist in memory are removed.",
        confirmLabel: "Reset mappings",
      },
      () => this.wiremockService.resetMappings(),
      "Mappings reset"
    );
  }

  resetScenarios(): void {
    this.confirmed(
      {
        title: "Reset scenarios",
        message: "Reset all scenarios to their initial state?",
        confirmLabel: "Reset scenarios",
      },
      () => this.wiremockService.resetScenarios(),
      "Scenarios reset"
    );
  }

  removeAll(count: number): void {
    this.confirmed(
      { title: "Remove all mappings", message: `Remove all ${mappingsOf(count)}?`, confirmLabel: "Remove all" },
      () => this.wiremockService.deleteAllMappings(),
      "All mappings removed"
    );
  }

  /** All mappings, or the ones with these ids. */
  export(scope = "all", ids?: string[]): void {
    this.run(this.wiremockService.downloadMappings(scope, ids));
  }

  /** Preview of the file, options, confirmation if mappings get removed, then POST /__admin/mappings/import. */
  import(file: File, existingIds: string[]): void {
    from(file.text())
      .pipe(
        map(text => MappingTransfer.parseImport(text)),
        catchError(err => {
          this.showError(`Cannot import "${file.name}": ${err.message ?? err}`);
          return EMPTY;
        }),
        switchMap(mappings =>
          ImportMappingsComponent.open(this.modalService, file.name, mappings, existingIds).pipe(
            switchMap(options => this.confirmImport(mappings, existingIds, options)),
            switchMap(options => this.wiremockService.importMappings(MappingTransfer.importBody(mappings, options))),
            map(() => mappings.length)
          )
        )
      )
      .subscribe({
        next: count => this.showInfo(`Imported ${mappingsOf(count)} from "${file.name}"`),
        error: err => this.showError(`Import of "${file.name}" failed: ${serverError(err)}`),
      });
  }

  private confirmImport(mappings: any[], existingIds: string[], options: ImportOptions): Observable<ImportOptions> {
    if (!options.deleteAllNotInImport) {
      return of(options);
    }
    const removed = MappingTransfer.preview(mappings, existingIds).notInImport.length;
    return ConfirmDialogComponent.open(this.modalService, {
      title: "Import and remove mappings",
      message: `Import ${mappingsOf(mappings.length)} and remove ${removed} existing mapping${
        removed === 1 ? " that is" : "s that are"
      } not in the file?`,
      confirmLabel: "Import and remove",
    }).pipe(map(() => options));
  }

  private confirmed(options: ConfirmDialogOptions, action: () => Observable<unknown>, done: string): void {
    this.run(ConfirmDialogComponent.open(this.modalService, options).pipe(switchMap(action)), done);
  }

  private run(action: Observable<unknown>, done?: string): void {
    action.subscribe({
      next: () => done && this.showInfo(done),
      error: err => UtilService.showErrorMessage(this.messageService, err),
    });
  }

  private showInfo(text: string): void {
    this.messageService.setMessage(new Message(text, MessageType.INFO));
  }

  private showError(text: string): void {
    this.messageService.setMessage(new Message(text, MessageType.ERROR, 10000));
  }
}
