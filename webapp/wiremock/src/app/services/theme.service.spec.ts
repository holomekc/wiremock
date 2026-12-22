import { TestBed } from "@angular/core/testing";

import { ThemeService } from "./theme.service";

describe("ThemeService", () => {
  let service: ThemeService;
  let dark: boolean;
  let systemChanged: () => void;

  const attribute = () => document.documentElement.getAttribute("data-bs-theme");
  let before: string | null;

  beforeEach(() => {
    before = attribute();
    localStorage.removeItem("theme");
    dark = false;
    spyOn(window, "matchMedia").and.callFake(
      () =>
        ({
          get matches() {
            return dark;
          },
          addEventListener: (_: string, listener: () => void) => (systemChanged = listener),
        }) as unknown as MediaQueryList
    );
    TestBed.configureTestingModule({});
    service = TestBed.inject(ThemeService);
  });

  afterEach(() => {
    localStorage.removeItem("theme");
    if (before) {
      document.documentElement.setAttribute("data-bs-theme", before);
    }
  });

  it("should be created", () => {
    expect(service).toBeTruthy();
  });

  it("sets the chosen theme", () => {
    service.setTheme("dark");
    expect(attribute()).toBe("dark");
    expect(service.getPreferredTheme()).toBe("dark");
  });

  it("resolves auto to the theme of the system", () => {
    service.setTheme("auto");
    expect(attribute()).toBe("light");
  });

  it("follows the system while the theme is auto", () => {
    service.setTheme("auto");
    const changes: string[] = [];
    service.changes$.subscribe(theme => changes.push(theme));

    dark = true;
    systemChanged();

    expect(attribute()).toBe("dark");
    expect(changes.length).toBe(2);
  });

  it("ignores the system when a theme is chosen", () => {
    service.setTheme("light");
    const changed = jasmine.createSpy();
    service.changes$.subscribe(changed);
    changed.calls.reset();

    dark = true;
    systemChanged();

    expect(attribute()).toBe("light");
    expect(changed).not.toHaveBeenCalled();
  });
});
