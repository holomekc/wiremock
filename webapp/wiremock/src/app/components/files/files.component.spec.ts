import { ComponentFixture, TestBed } from "@angular/core/testing";

import { FilesComponent } from "./files.component";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";

describe("FilesComponent", () => {
  let component: FilesComponent;
  let fixture: ComponentFixture<FilesComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
    }).compileComponents();

    fixture = TestBed.createComponent(FilesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });
});
