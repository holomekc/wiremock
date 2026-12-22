import { ComponentFixture, TestBed } from "@angular/core/testing";
import { SimpleChange } from "@angular/core";
import { Router } from "@angular/router";

import { LayoutComponent } from "./layout.component";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";
import { LoggedRequest } from "../../model/wiremock/logged-request";

describe("LayoutComponent query params", () => {
  let component: LayoutComponent;
  let fixture: ComponentFixture<LayoutComponent>;
  let router: Router;
  let url: string;

  const setItems = (items: LoggedRequest[]) => {
    const previous = component.items;
    component.items = items;
    component.ngOnChanges({ items: new SimpleChange(previous, items, false) });
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [WiremockTestingModule] }).compileComponents();
    router = TestBed.inject(Router);
    url = "/unmatched?method=GET";
    spyOnProperty(router, "url", "get").and.callFake(() => url);
    spyOn(router, "navigate").and.resolveTo(true);
    fixture = TestBed.createComponent(LayoutComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("keeps the other query params, like a filter, when it selects an item", () => {
    setItems([new LoggedRequest().deserialize({ id: "r1", url: "/a", method: "GET", loggedDate: 0 } as any)]);

    expect(router.navigate).toHaveBeenCalledWith(["/unmatched"], {
      queryParams: { active: "r1" },
      queryParamsHandling: "merge",
    });
  });

  it("removes only the selection when no item is left", () => {
    url = "/unmatched?method=GET&active=r1";

    setItems([]);

    expect(router.navigate).toHaveBeenCalledWith(["/unmatched"], {
      queryParams: { active: null },
      queryParamsHandling: "merge",
    });
  });

  it("does not navigate when there is no selection to remove", () => {
    setItems([]);

    expect(router.navigate).not.toHaveBeenCalled();
  });
});
