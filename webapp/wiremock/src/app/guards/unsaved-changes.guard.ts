import { CanDeactivateFn } from "@angular/router";
import { UnsavedChanges } from "../interfaces/unsaved-changes";

/** Asks before a page with unsaved edits is left. */
export const unsavedChangesGuard: CanDeactivateFn<UnsavedChanges> = page => !page.dirty || page.confirmLeave();
