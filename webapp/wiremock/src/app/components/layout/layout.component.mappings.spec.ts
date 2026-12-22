import "@angular/localize/init";
import { Location } from "@angular/common";
import { ComponentFixture, fakeAsync, TestBed, tick } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { of, Subject } from "rxjs";
import { delay, take } from "rxjs/operators";
import { ConfirmDialogComponent } from "../../dialogs/confirm-dialog/confirm-dialog.component";
import { StubMapping } from "../../model/wiremock/stub-mapping";
import { MonacoLoaderService } from "../../services/monaco/monaco-loader.service";
import { WiremockService } from "../../services/wiremock.service";
import { FakeMonaco } from "../../testing/fake-monaco";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";
import { PaneService } from "../../ui/pane.service";
import { MappingsComponent } from "../mappings/mappings.component";

/** The real page with a draft in the real history. */
describe("LayoutComponent history of the mappings", () => {
  let router: Router;
  let location: Location;
  let pane: PaneService;
  let fixture: ComponentFixture<unknown>;
  /** One for each dialog that was opened. */
  let dialogs: Subject<boolean>[];

  const el = <T extends HTMLElement = HTMLElement>(selector: string): T =>
    fixture.nativeElement.querySelector(selector);
  const settle = () => {
    for (let i = 0; i < 3; i++) {
      tick(300);
      fixture.detectChanges();
    }
  };
  const click = (selector: string) => {
    el(selector).click();
    settle();
  };
  const type = (selector: string, text: string) => {
    const field = el<HTMLTextAreaElement>(selector);
    field.value = text;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    settle();
  };
  const back = () => {
    location.back();
    settle();
  };
  /** Like the real dialog: emits for Discard and only completes for Keep editing. */
  const answer = (dialog: number, discard: boolean) => {
    if (discard) {
      dialogs[dialog].next(true);
    }
    dialogs[dialog].complete();
    settle();
  };
  const name = () => el<HTMLTextAreaElement>("#wmMappingName").value;
  const active = () => router.parseUrl(router.url).queryParamMap.get("active");

  const open = (phone: boolean) => {
    spyOn(PaneService.prototype, "isPhone").and.returnValue(phone);
    TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
      providers: [
        provideRouter([
          { path: "mappings", component: MappingsComponent },
          { path: "**", children: [] },
        ]),
        { provide: MonacoLoaderService, useValue: { load: () => Promise.resolve(new FakeMonaco().monacoApi) } },
      ],
    });
    const wiremock = TestBed.inject(WiremockService);
    const mappings = ["a", "b"].map(id => ({ id, uuid: id, name: id, request: { url: "/" + id }, response: {} }));
    spyOn(wiremock, "getProxyConfig").and.returnValue(of({ proxyConfig: {} } as any));
    spyOn(wiremock, "getMappings").and.callFake(() => of({ mappings } as any).pipe(delay(1)));
    spyOn(wiremock, "saveNewMapping").and.callFake(json =>
      of(new StubMapping().deserialize({ ...JSON.parse(json), id: "new", uuid: "new" }))
    );
    dialogs = [];
    spyOn(ConfirmDialogComponent, "open").and.callFake(() => {
      const dialog = new Subject<any>();
      dialogs.push(dialog);
      return dialog.pipe(take(1));
    });
    router = TestBed.inject(Router);
    router.setUpLocationChangeListener();
    location = TestBed.inject(Location);
    pane = TestBed.inject(PaneService);
    RouterTestingHarness.create().then(harness => (fixture = harness.fixture));
    tick();
    router.navigateByUrl("/other");
    settle();
    router.navigateByUrl("/mappings");
    settle();
  };

  const leaveCopy = (how: () => void) => {
    open(true);
    click('li[id="a"]');
    click("#wmDuplicate");
    expect(name()).toBe("a (copy)");
    how();
    expect(dialogs.length).toBe(1);
  };

  for (const [button, how] of [
    ["system", () => back()],
    ["head", () => click("[aria-label='Back']")],
  ] as const) {
    it(`phone: Back of the ${button} from a copy asks once, Keep editing keeps it`, fakeAsync(() => {
      leaveCopy(how);
      answer(0, false);

      expect(dialogs.length).toBe(1);
      expect(name()).toBe("a (copy)");
      expect(pane.detailOpen()).toBeTrue();
      expect(active()).toBeNull();

      // the list is still below the detail
      how();
      expect(dialogs.length).toBe(2);
      answer(1, true);
      expect(pane.detailOpen()).toBeFalse();
      expect(router.url).toContain("/mappings");
      back();
      expect(router.url).toBe("/other");
    }));

    it(`phone: Back of the ${button} from a copy asks once, Discard shows the list`, fakeAsync(() => {
      leaveCopy(how);
      answer(0, true);

      expect(dialogs.length).toBe(1);
      expect(pane.detailOpen()).toBeFalse();
      expect(name()).toBe("a");
      expect(active()).toBe("a");
      back();
      expect(router.url).toBe("/other");
    }));
  }

  it("desktop: Back from an edited mapping asks once", fakeAsync(() => {
    open(false);
    click('li[id="b"]');
    type("#wmMappingName", "mine");

    back();
    expect(dialogs.length).toBe(1);
    answer(0, false);
    expect(name()).toBe("mine");
    expect(active()).toBe("b");

    click('li[id="a"]');
    expect(dialogs.length).toBe(2);
    answer(1, true);
    expect(name()).toBe("a");
    expect(active()).toBe("a");
    expect(dialogs.length).toBe(2);
  }));

  it("shows a new mapping outside of the search", fakeAsync(() => {
    open(false);
    type("#wmSearchInput", "/b");
    expect(el('li[id="a"]')).toBeNull();

    click("#wmNewMapping");
    type("#wmMappingName", "fresh");
    expect(name()).toBe("fresh");
    click(".wmSaveBar .btn-primary");

    expect(name()).toBe("fresh");
    expect(active()).toBe("new");
  }));
});
