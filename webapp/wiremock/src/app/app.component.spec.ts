import { TestBed } from "@angular/core/testing";
import { AppComponent } from "./app.component";
import { WiremockTestingModule } from "./testing/wiremock-testing.module";

describe("AppComponent", () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WiremockTestingModule],
    }).compileComponents();
  });
  it("should create the app", async () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.debugElement.componentInstance;
    expect(app).toBeTruthy();
  });
  it(`should have as title 'app'`, async () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.debugElement.componentInstance;
    expect(app.title).toEqual("app");
  });
  it("should render the router outlet", async () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const compiled = fixture.debugElement.nativeElement;
    expect(compiled.querySelector("router-outlet")).not.toBeNull();
  });

  it("uses the chosen theme on every page, also before the login", () => {
    localStorage.setItem("theme", "light");
    document.documentElement.setAttribute("data-bs-theme", "dark");

    TestBed.createComponent(AppComponent);

    expect(document.documentElement.getAttribute("data-bs-theme")).toBe("light");
    localStorage.removeItem("theme");
  });
});
