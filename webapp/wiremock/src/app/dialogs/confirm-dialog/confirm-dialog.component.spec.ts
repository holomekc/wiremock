import { ApplicationRef } from "@angular/core";
import { fakeAsync, flush, TestBed } from "@angular/core/testing";
import { NgbModal, NgbModalModule } from "@ng-bootstrap/ng-bootstrap";

import { ConfirmDialogComponent } from "./confirm-dialog.component";

describe("ConfirmDialogComponent", () => {
  let modalService: NgbModal;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [ConfirmDialogComponent],
      imports: [NgbModalModule],
    }).compileComponents();

    modalService = TestBed.inject(NgbModal);
  });

  afterEach(() => {
    modalService.dismissAll();
  });

  const openDialog = (cancelLabel?: string) => {
    let confirmed = false;
    let completed = false;
    ConfirmDialogComponent.open(modalService, {
      title: "Remove mapping",
      message: 'Remove mapping "/some/url"?',
      confirmLabel: "Remove",
      cancelLabel,
    }).subscribe({
      next: () => (confirmed = true),
      complete: () => (completed = true),
    });
    TestBed.inject(ApplicationRef).tick();
    flush();
    const modal = document.querySelector("wm-confirm-dialog") as HTMLElement;
    return {
      modal,
      confirmButton: modal.querySelector(".btn-confirm") as HTMLButtonElement,
      cancelButton: modal.querySelector(".btn-cancel") as HTMLButtonElement,
      result: () => ({ confirmed, completed }),
    };
  };

  it("shows title, message and confirm label", fakeAsync(() => {
    const { modal, confirmButton, cancelButton } = openDialog();

    expect(modal.querySelector(".modal-title")?.textContent).toContain("Remove mapping");
    expect(modal.querySelector(".modal-body")?.textContent).toContain('Remove mapping "/some/url"?');
    expect(confirmButton.textContent?.trim()).toBe("Remove");
    expect(confirmButton.type).toBe("button");
    expect(cancelButton.textContent?.trim()).toBe("Cancel");
  }));

  it("shows another cancel label", fakeAsync(() => {
    expect(openDialog("Keep editing").cancelButton.textContent?.trim()).toBe("Keep editing");
  }));

  it("focuses the cancel button by default", fakeAsync(() => {
    const { cancelButton } = openDialog();

    expect(document.activeElement).toBe(cancelButton);
  }));

  it("emits once when confirmed", fakeAsync(() => {
    const { confirmButton, result } = openDialog();

    confirmButton.click();
    flush();

    expect(result()).toEqual({ confirmed: true, completed: true });
  }));

  it("completes without emitting when cancelled", fakeAsync(() => {
    const { cancelButton, result } = openDialog();

    cancelButton.click();
    flush();

    expect(result()).toEqual({ confirmed: false, completed: true });
  }));

  it("completes without emitting when closed via the close icon", fakeAsync(() => {
    const { modal, result } = openDialog();

    (modal.querySelector(".btn-close") as HTMLButtonElement).click();
    flush();

    expect(result()).toEqual({ confirmed: false, completed: true });
  }));

  // ng-bootstrap handles Escape in a requestAnimationFrame outside the Angular zone, so use real async timing here.
  it("completes without emitting when Escape is pressed", async () => {
    let confirmed = false;
    let completed = false;
    ConfirmDialogComponent.open(modalService, { title: "t", message: "m" }).subscribe({
      next: () => (confirmed = true),
      complete: () => (completed = true),
    });
    TestBed.inject(ApplicationRef).tick();
    await new Promise(resolve => setTimeout(resolve));

    const modalWindow = document.querySelector("ngb-modal-window") as HTMLElement;
    modalWindow.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve)));

    expect({ confirmed, completed }).toEqual({ confirmed: false, completed: true });
  });

  it("completes without emitting when dismissed otherwise (e.g. backdrop)", fakeAsync(() => {
    const { result } = openDialog();

    modalService.dismissAll("backdrop");
    flush();

    expect(result()).toEqual({ confirmed: false, completed: true });
  }));

  it("defaults the confirm label to Delete", fakeAsync(() => {
    ConfirmDialogComponent.open(modalService, { title: "t", message: "m" }).subscribe();
    TestBed.inject(ApplicationRef).tick();
    flush();

    const confirmButton = document.querySelector("wm-confirm-dialog .btn-confirm") as HTMLButtonElement;
    expect(confirmButton.textContent?.trim()).toBe("Delete");
  }));
});
