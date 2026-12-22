import "@angular/localize/init";
import { Location } from "@angular/common";
import { Component, signal } from "@angular/core";
import { ComponentFixture, fakeAsync, TestBed, tick } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";

import { WiremockTestingModule } from "../../testing/wiremock-testing.module";
import { TreeTestItem } from "../tree-view/tree-test-items";
import { PaneService } from "../../ui/pane.service";

const NAMES = ["one", "two & drei/ü"];

@Component({
  selector: "wm-history-host",
  standalone: false,
  template: `<wm-layout [items]="items()" (activeItemChange)="chosen.push($event?.getId())"
    ><ng-template #content let-item
      ><wm-detail-head></wm-detail-head>
      <p class="content">{{ item?.getId() }}</p></ng-template
    ></wm-layout
  >`,
})
class HistoryHostComponent {
  items = signal<TreeTestItem[]>([]);
  chosen: (string | undefined)[] = [];
}

@Component({ selector: "wm-history-other", template: "other" })
class OtherComponent {}

describe("LayoutComponent history", () => {
  let router: Router;
  let location: Location;
  let pane: PaneService;
  let fixture: ComponentFixture<unknown>;
  let harness: RouterTestingHarness;

  const el = <T extends HTMLElement = HTMLElement>(selector: string): T =>
    fixture.nativeElement.querySelector(selector);
  const settle = () => {
    tick(300);
    fixture.detectChanges();
    tick(300);
    fixture.detectChanges();
  };
  const page = (): HistoryHostComponent | undefined =>
    fixture.debugElement.query(node => node.componentInstance instanceof HistoryHostComponent)?.componentInstance;
  const go = (url: string) => {
    router.navigateByUrl(url);
    settle();
    page()?.items.set(NAMES.map(name => new TreeTestItem(name)));
    settle();
  };
  const back = () => {
    location.back();
    settle();
  };
  const active = () => router.parseUrl(router.url).queryParamMap.get("active");
  const row = (name: string) => el(`li[id="${name}"]`);

  const setUp = (phone: boolean) => {
    spyOn(PaneService.prototype, "isPhone").and.returnValue(phone);
    TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
      declarations: [HistoryHostComponent],
      providers: [
        provideRouter([
          { path: "page", component: HistoryHostComponent },
          { path: "other", component: OtherComponent },
        ]),
      ],
    });
    router = TestBed.inject(Router);
    router.setUpLocationChangeListener();
    location = TestBed.inject(Location);
    pane = TestBed.inject(PaneService);
    RouterTestingHarness.create().then(created => (harness = created));
    tick();
    fixture = harness.fixture;
  };

  it("phone: Back leads from the detail to the list and then to the page before", fakeAsync(() => {
    setUp(true);
    go("/other");
    go("/page");
    expect(pane.detailOpen()).toBeFalse();

    row(NAMES[1]).click();
    settle();
    expect(pane.detailOpen()).toBeTrue();
    expect(active()).toBe(NAMES[1]);

    back();
    expect(pane.detailOpen()).toBeFalse();
    expect(router.url).toContain("/page");
    expect(active()).toBe(NAMES[1]);
    expect(el(".content").textContent).toBe(NAMES[1]);

    back();
    expect(router.url).toBe("/other");
  }));

  it("the last of two quick selections wins", fakeAsync(() => {
    setUp(false);
    go("/page");
    expect(active()).toBe(NAMES[0]);

    row(NAMES[1]).click();
    row(NAMES[0]).click();
    settle();

    expect(active()).toBe(NAMES[0]);
    expect(el(".content").textContent).toBe(NAMES[0]);
  }));

  it("phone: the selected item gets an entry as well, and Forward opens it again", fakeAsync(() => {
    setUp(true);
    go("/other");
    go("/page");

    row(NAMES[0]).click();
    settle();
    back();
    expect(pane.detailOpen()).toBeFalse();

    location.forward();
    settle();
    expect(pane.detailOpen()).toBeTrue();
  }));

  it("phone: the Back button in the head does not leave an entry behind", fakeAsync(() => {
    setUp(true);
    go("/other");
    go("/page");
    row(NAMES[1]).click();
    settle();

    el("[aria-label='Back']").click();
    settle();
    expect(pane.detailOpen()).toBeFalse();
    expect(router.url).toContain("/page");

    back();
    expect(router.url).toBe("/other");
  }));

  it("phone: Back from a detail that a link opened returns to the page with the link", fakeAsync(() => {
    setUp(true);
    go("/other");
    go("/page?active=" + encodeURIComponent(NAMES[1]));
    expect(pane.detailOpen()).toBeTrue();
    expect(el(".content").textContent).toBe(NAMES[1]);

    back();
    expect(router.url).toBe("/other");
  }));

  it("phone: the Back button in the head leads from such a detail to its list", fakeAsync(() => {
    setUp(true);
    go("/other");
    go("/page?active=one");

    el("[aria-label='Back']").click();
    settle();
    expect(pane.detailOpen()).toBeFalse();
    expect(router.url).toContain("/page");

    back();
    expect(router.url).toBe("/other");
  }));

  it("phone: Back leads from a link opened from outside to the list", fakeAsync(() => {
    setUp(true);
    go("/page?active=one");
    expect(pane.detailOpen()).toBeTrue();

    back();
    expect(pane.detailOpen()).toBeFalse();
    expect(router.url).toContain("/page");
  }));

  it("phone: Back from another page shows the detail again", fakeAsync(() => {
    setUp(true);
    go("/other");
    go("/page");
    row(NAMES[1]).click();
    settle();
    go("/other");

    back();
    expect(pane.detailOpen()).toBeTrue();
    expect(active()).toBe(NAMES[1]);

    back();
    expect(pane.detailOpen()).toBeFalse();
    expect(router.url).toContain("/page");
  }));

  it("desktop: only the choice of an item gets an entry", fakeAsync(() => {
    setUp(false);
    go("/other");
    const pushed = spyOn(location, "go").and.callThrough();
    go("/page");
    expect(active()).toBe(NAMES[0]);
    row(NAMES[0]).click();
    settle();
    expect(pushed.calls.allArgs().map(args => args[0])).toEqual(["/page"]);

    row(NAMES[1]).click();
    settle();
    expect(pushed).toHaveBeenCalledTimes(2);

    back();
    expect(active()).toBe(NAMES[0]);
    back();
    expect(router.url).toBe("/other");
  }));

  it("desktop: tells the page once which item Back and Forward show", fakeAsync(() => {
    setUp(false);
    go("/page");
    row(NAMES[1]).click();
    settle();
    const chosen = page()!.chosen;
    expect(chosen).toEqual([NAMES[0], NAMES[1]]);
    const navigate = spyOn(router, "navigate").and.callThrough();

    back();
    expect(el(".content").textContent).toBe(NAMES[0]);
    expect(chosen.slice(2)).toEqual([NAMES[0]]);

    location.forward();
    settle();
    expect(el(".content").textContent).toBe(NAMES[1]);
    expect(chosen.slice(3)).toEqual([NAMES[1]]);
    expect(navigate).not.toHaveBeenCalled();
  }));

  it("desktop: tells the page which item it gets instead of one that is gone", fakeAsync(() => {
    setUp(false);
    go("/page");
    row(NAMES[1]).click();
    settle();
    page()!.items.set([new TreeTestItem("three"), new TreeTestItem(NAMES[1])]);
    settle();
    page()!.chosen = [];

    back();
    expect(active()).toBe("three");
    expect(page()!.chosen).toEqual(["three"]);
  }));
});
