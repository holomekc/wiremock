import { TestBed } from "@angular/core/testing";
import { MonacoLoaderService, MONACO_STYLESHEET, MONACO_THEMES } from "./monaco-loader.service";
import { MONACO_IMPORTER } from "./monaco-api";
import { FakeMonaco } from "../../testing/fake-monaco";

describe("MonacoLoaderService", () => {
  let fake: FakeMonaco;
  let importer: jasmine.Spy;

  const stylesheetLinks = (): HTMLLinkElement[] => {
    return Array.from(document.head.querySelectorAll<HTMLLinkElement>(`link[href$="${MONACO_STYLESHEET}"]`));
  };

  const settleStylesheet = () => {
    stylesheetLinks().forEach(link => link.dispatchEvent(new Event("load")));
  };

  beforeEach(() => {
    stylesheetLinks().forEach(link => link.remove());
    fake = new FakeMonaco();
    importer = jasmine.createSpy("importer").and.callFake(() => Promise.resolve(fake.monacoApi));
    TestBed.configureTestingModule({ providers: [{ provide: MONACO_IMPORTER, useValue: importer }] });
  });

  afterEach(() => stylesheetLinks().forEach(link => link.remove()));

  it("does not import Monaco before an editor asks for it", () => {
    TestBed.inject(MonacoLoaderService);
    expect(importer).not.toHaveBeenCalled();
    expect(stylesheetLinks().length).toBe(0);
  });

  it("imports Monaco and its stylesheet only once", async () => {
    const service = TestBed.inject(MonacoLoaderService);

    const first = service.load();
    const second = service.load();
    settleStylesheet();

    expect(await first).toBe(fake.monacoApi);
    expect(await second).toBe(fake.monacoApi);
    expect(importer).toHaveBeenCalledTimes(1);
    expect(stylesheetLinks().length).toBe(1);
  });

  it("resolves only after the stylesheet is there, so Monaco measures with its styles", async () => {
    const service = TestBed.inject(MonacoLoaderService);
    let resolved = false;
    service.load().then(() => (resolved = true));

    await new Promise(resolve => setTimeout(resolve));
    expect(resolved).toBeFalse();

    settleStylesheet();
    await new Promise(resolve => setTimeout(resolve));
    expect(resolved).toBeTrue();
  });

  it("still resolves when the stylesheet fails to load", async () => {
    const service = TestBed.inject(MonacoLoaderService);
    const loading = service.load();
    stylesheetLinks().forEach(link => link.dispatchEvent(new Event("error")));

    expect(await loading).toBe(fake.monacoApi);
  });

  it("defines the light and dark WireMock themes", async () => {
    const service = TestBed.inject(MonacoLoaderService);
    const loading = service.load();
    settleStylesheet();
    await loading;

    expect(Object.keys(fake.definedThemes).sort()).toEqual([MONACO_THEMES.dark, MONACO_THEMES.light].sort());
    expect((fake.definedThemes[MONACO_THEMES.dark] as { base: string }).base).toBe("vs-dark");
    expect((fake.definedThemes[MONACO_THEMES.light] as { base: string }).base).toBe("vs");
  });
});
