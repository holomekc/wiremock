import { ComponentFixture, TestBed } from "@angular/core/testing";
import { of, throwError } from "rxjs";

import { TreeViewComponent } from "./tree-view.component";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";
import { Item } from "../../model/wiremock/item";
import { StubMapping } from "../../model/wiremock/stub-mapping";
import { WiremockService } from "../../services/wiremock.service";
import { MessageService, MessageType } from "../message/message.service";
import { TreeTestItem } from "./tree-test-items";

describe("TreeViewComponent folder export", () => {
  let fixture: ComponentFixture<TreeViewComponent>;
  let downloadMappings: jasmine.Spy;

  const mapping = (id: string, folder?: string): StubMapping =>
    new StubMapping().deserialize(<any>{
      uuid: id,
      request: { method: "GET", url: "/" + id },
      response: { status: 200 },
      metadata: folder ? { "wiremock-gui": { folder } } : undefined,
    });

  const row = (id: string): HTMLElement => fixture.nativeElement.querySelector(`li[id="${id}"]`);
  const ids = (): string[] =>
    Array.from(fixture.nativeElement.querySelectorAll("li.wmListItem")).map((li: any) => li.id as string);
  const exportButton = (id: string): HTMLButtonElement | null => row(id).querySelector(".wmFolderExport");
  const setItems = (items: Item[]) => {
    fixture.componentRef.setInput("items", items);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
    }).compileComponents();
    downloadMappings = spyOn(TestBed.inject(WiremockService), "downloadMappings").and.returnValue(of(1));
    fixture = TestBed.createComponent(TreeViewComponent);
    fixture.detectChanges();
  });

  it("exports all mappings of a folder including its sub folders", () => {
    setItems([mapping("a1", "/a"), mapping("ab1", "/a/b"), mapping("c1", "/c"), mapping("root")]);

    exportButton("a")!.click();

    expect(downloadMappings).toHaveBeenCalledTimes(1);
    const [scope, exported] = downloadMappings.calls.mostRecent().args;
    expect(scope).toBe("a");
    expect([...exported].sort()).toEqual(["a1", "ab1"]);
  });

  it("does not open or close the folder", () => {
    setItems([mapping("a1", "/a"), mapping("root")]);

    exportButton("a")!.click();
    fixture.detectChanges();

    expect(ids()).toEqual(["a", "root"]);
  });

  it("offers no export for mappings without folder and for other items", () => {
    setItems([mapping("root"), new TreeTestItem("file", "/files") as Item]);

    expect(exportButton("root")).toBeNull();
    expect(exportButton("files")).toBeNull();
  });

  it("shows an error when the export fails", () => {
    const setMessage = spyOn(TestBed.inject(MessageService), "setMessage");
    downloadMappings.and.returnValue(throwError(() => ({ status: 500, message: "boom" })));
    setItems([mapping("a1", "/a")]);

    exportButton("a")!.click();

    expect(setMessage.calls.mostRecent().args[0].type).toBe(MessageType.ERROR);
  });
});
