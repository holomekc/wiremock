import { of } from "rxjs";
import { UnsavedChanges } from "../interfaces/unsaved-changes";
import { unsavedChangesGuard } from "./unsaved-changes.guard";

describe("unsavedChangesGuard", () => {
  const leave = (page: Partial<UnsavedChanges>) =>
    unsavedChangesGuard(page as UnsavedChanges, undefined!, undefined!, undefined!);

  it("lets a page without edits go", () => {
    const confirmLeave = jasmine.createSpy();

    expect(leave({ dirty: false, confirmLeave })).toBeTrue();
    expect(confirmLeave).not.toHaveBeenCalled();
  });

  it("asks when there are edits", () => {
    const answer = of(false);

    expect(leave({ dirty: true, confirmLeave: () => answer })).toBe(answer);
  });
});
