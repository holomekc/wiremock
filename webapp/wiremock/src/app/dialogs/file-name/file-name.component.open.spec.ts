import { NgbModal } from "@ng-bootstrap/ng-bootstrap";

import { FileNameComponent } from "./file-name.component";

describe("FileNameComponent.open", () => {
  const modalReturning = (result: Promise<any>) => {
    const componentInstance = {} as FileNameComponent;
    const modalService = jasmine.createSpyObj<NgbModal>("NgbModal", ["open"]);
    modalService.open.and.returnValue({ componentInstance, result } as any);
    return { modalService, componentInstance };
  };

  const collect = async (modalService: NgbModal, fileName?: string) => {
    const emitted: string[] = [];
    let completed = false;
    await new Promise<void>((resolve, reject) =>
      FileNameComponent.open(modalService, fileName).subscribe({
        next: name => emitted.push(name),
        error: reject,
        complete: () => {
          completed = true;
          resolve();
        },
      })
    );
    return { emitted, completed };
  };

  it("prefills the given file name", async () => {
    const { modalService, componentInstance } = modalReturning(Promise.resolve("a.json"));

    await collect(modalService, "prefill.json");

    expect(modalService.open).toHaveBeenCalledOnceWith(FileNameComponent);
    expect(componentInstance.fileName).toBe("prefill.json");
  });

  it("emits the chosen file name", async () => {
    const { modalService } = modalReturning(Promise.resolve("some/folder/a.json"));

    const { emitted, completed } = await collect(modalService);

    expect(emitted).toEqual(["some/folder/a.json"]);
    expect(completed).toBeTrue();
  });

  it("completes without a value and without an error when cancelled", async () => {
    const { modalService } = modalReturning(Promise.reject("canceled"));

    const { emitted, completed } = await collect(modalService);

    expect(emitted).toEqual([]);
    expect(completed).toBeTrue();
  });
});
