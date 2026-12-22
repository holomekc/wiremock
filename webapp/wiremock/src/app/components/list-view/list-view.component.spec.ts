// ngb-pagination needs $localize, which only the app build polyfills
import "@angular/localize/init";
import { ComponentFixture, TestBed } from "@angular/core/testing";

import { ListViewComponent } from "./list-view.component";
import { LoggedRequest } from "../../model/wiremock/logged-request";
import { UtilService } from "../../services/util.service";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";

describe("ListViewComponent", () => {
  let component: ListViewComponent;
  let fixture: ComponentFixture<ListViewComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(ListViewComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });

  it("scrolls to the active item when it changes, not when the list reloads", () => {
    const items = ["1", "2"].map(id => new LoggedRequest().deserialize({ id, url: "/", loggedDate: 0 } as any));
    const scroll = spyOn(UtilService, "scrollIntoView");

    fixture.componentRef.setInput("items", items);
    fixture.componentRef.setInput("activeItem", items[1]);
    fixture.detectChanges();
    expect(scroll).toHaveBeenCalledTimes(1);

    fixture.componentRef.setInput("items", [...items]);
    fixture.detectChanges();
    expect(scroll).toHaveBeenCalledTimes(1);

    const reloaded = new LoggedRequest().deserialize({ id: "2", url: "/", loggedDate: 0 } as any);
    fixture.componentRef.setInput("activeItem", reloaded);
    fixture.detectChanges();
    expect(scroll).toHaveBeenCalledTimes(1);

    fixture.componentRef.setInput("activeItem", items[0]);
    fixture.detectChanges();
    expect(scroll).toHaveBeenCalledTimes(2);
  });
});
