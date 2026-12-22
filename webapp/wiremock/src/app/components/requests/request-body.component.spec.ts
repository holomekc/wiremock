import { ComponentFixture, TestBed } from "@angular/core/testing";

import { WiremockTestingModule } from "../../testing/wiremock-testing.module";
import { RequestBodyComponent } from "./request-body.component";

describe("RequestBodyComponent", () => {
  let fixture: ComponentFixture<RequestBodyComponent>;

  // highlight.js loads and colours asynchronously
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise(resolve => setTimeout(resolve, 100));
    fixture.detectChanges();
  };
  const show = async (body: string) => {
    fixture.componentRef.setInput("body", body);
    await settle();
  };
  const code = () => fixture.nativeElement.querySelector("code").textContent as string;
  const button = (selector: string) => fixture.nativeElement.querySelector(selector) as HTMLButtonElement | null;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [WiremockTestingModule] }).compileComponents();
    fixture = TestBed.createComponent(RequestBodyComponent);
  });

  it("formats JSON and shows it raw on demand", async () => {
    await show('{"a":[1]}');
    expect(code()).toBe('{\n  "a": [\n    1\n  ]\n}');

    button(".wmShowRaw")!.click();
    await settle();
    expect(code()).toBe('{"a":[1]}');
  });

  it("keeps the numbers of formatted JSON", async () => {
    await show('{"id":9007199254740993,"n":1.0}');

    expect(code()).toBe('{\n  "id": 9007199254740993,\n  "n": 1.0\n}');
  });

  it("formats XML", async () => {
    await show("<a><b>1</b></a>");

    expect(code()).toBe("<a>\n  <b>1</b>\n</a>");
  });

  it("shows anything else as it is", async () => {
    await show("<not xml & more");

    expect(code()).toBe("<not xml & more");
    expect(button(".wmShowRaw")).toBeNull();
    expect(button(".wmShowAll")).toBeNull();
  });

  it("folds many lines and one long line", async () => {
    await show(Array.from({ length: 100 }, (_, i) => "line " + i).join("\n"));
    expect(code().split("\n").length).toBe(30);

    button(".wmShowAll")!.click();
    await settle();
    expect(code().split("\n").length).toBe(100);

    button(".wmShowAll")!.click();
    fixture.componentRef.setInput("lines", 12);
    await settle();
    expect(code().split("\n").length).toBe(12);

    await show("x".repeat(10_000));
    expect(code().length).toBe(3000);
  });
});
