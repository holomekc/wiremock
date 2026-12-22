import { ComponentFixture, TestBed } from "@angular/core/testing";
import { NgbActiveModal, NgbModal } from "@ng-bootstrap/ng-bootstrap";

import { ImportMappingsComponent } from "./import-mappings.component";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";
import { ImportOptions } from "../../model/wiremock/mapping-transfer";

describe("ImportMappingsComponent", () => {
  let fixture: ComponentFixture<ImportMappingsComponent>;
  let component: ImportMappingsComponent;
  let activeModal: NgbActiveModal;

  const mappings = [
    { id: "a", name: "Mapping A", request: { url: "/a" } },
    { id: "b", request: { url: "/b" } },
    { request: { urlPath: "/new" } },
  ];

  const text = (): string => fixture.nativeElement.textContent.replace(/\s+/g, " ");
  const el = <T extends HTMLElement>(selector: string): T => fixture.nativeElement.querySelector(selector);

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
    }).compileComponents();
    fixture = TestBed.createComponent(ImportMappingsComponent);
    component = fixture.componentInstance;
    activeModal = TestBed.inject(NgbActiveModal);
    component.init("export.json", mappings, ["a", "b", "x", "y"]);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it("summarizes the file", () => {
    expect(text()).toContain("export.json");
    expect(text()).toContain("3 mappings");
    expect(text()).toContain("1 new");
    expect(text()).toContain("2 already exist");
  });

  it("names the conflicting mappings", () => {
    const conflicts = Array.from(fixture.nativeElement.querySelectorAll(".wmImportConflict")).map((li: any) =>
      li.textContent.trim()
    );

    expect(conflicts).toEqual(["Mapping A", "/b"]);
  });

  it("imports with overwrite and without removal by default", () => {
    const close = spyOn(activeModal, "close");

    el<HTMLButtonElement>(".btn-import").click();

    expect(close).toHaveBeenCalledOnceWith(<ImportOptions>{
      duplicatePolicy: "OVERWRITE",
      deleteAllNotInImport: false,
    });
  });

  it("imports with the chosen options", async () => {
    const close = spyOn(activeModal, "close");

    el<HTMLInputElement>("#wmImportIgnore").click();
    el<HTMLInputElement>("#wmImportDeleteOthers").click();
    fixture.detectChanges();
    await fixture.whenStable();
    el<HTMLButtonElement>(".btn-import").click();

    expect(close).toHaveBeenCalledOnceWith(<ImportOptions>{ duplicatePolicy: "IGNORE", deleteAllNotInImport: true });
  });

  it("warns how many mappings the removal affects", async () => {
    expect(el(".wmImportDeleteWarning")).toBeNull();

    el<HTMLInputElement>("#wmImportDeleteOthers").click();
    fixture.detectChanges();

    expect(el(".wmImportDeleteWarning").textContent).toContain("2");
  });

  it("does not import on cancel", () => {
    const close = spyOn(activeModal, "close");
    const dismiss = spyOn(activeModal, "dismiss");

    el<HTMLButtonElement>(".btn-cancel").click();

    expect(close).not.toHaveBeenCalled();
    expect(dismiss).toHaveBeenCalled();
  });

  describe("open", () => {
    it("emits the options once confirmed", async () => {
      const result = Promise.resolve(<ImportOptions>{ duplicatePolicy: "IGNORE", deleteAllNotInImport: false });
      const instance = jasmine.createSpyObj<ImportMappingsComponent>("ImportMappingsComponent", ["init"]);
      const modalService = jasmine.createSpyObj<NgbModal>("NgbModal", ["open"]);
      modalService.open.and.returnValue(<any>{ componentInstance: instance, result });

      const emitted: ImportOptions[] = [];
      ImportMappingsComponent.open(modalService, "f.json", mappings, ["a"]).subscribe(o => emitted.push(o));
      await result;
      await Promise.resolve();

      expect(instance.init).toHaveBeenCalledOnceWith("f.json", mappings, ["a"]);
      expect(emitted).toEqual([{ duplicatePolicy: "IGNORE", deleteAllNotInImport: false }]);
    });

    it("emits nothing when dismissed", async () => {
      const result = Promise.reject("cancel");
      const modalService = jasmine.createSpyObj<NgbModal>("NgbModal", ["open"]);
      modalService.open.and.returnValue(<any>{ componentInstance: { init: () => undefined }, result });

      let emitted = false;
      let completed = false;
      ImportMappingsComponent.open(modalService, "f.json", mappings, []).subscribe({
        next: () => (emitted = true),
        complete: () => (completed = true),
      });
      await result.catch(() => undefined);
      await Promise.resolve();
      await Promise.resolve();

      expect(emitted).toBeFalse();
      expect(completed).toBeTrue();
    });
  });
});
