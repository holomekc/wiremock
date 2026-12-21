import { ComponentFixture, TestBed } from "@angular/core/testing";

import { FileNameComponent } from "./file-name.component";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";

describe("FileNameComponent", () => {
  let component: FileNameComponent;
  let fixture: ComponentFixture<FileNameComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
    }).compileComponents();

    fixture = TestBed.createComponent(FileNameComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });
});
