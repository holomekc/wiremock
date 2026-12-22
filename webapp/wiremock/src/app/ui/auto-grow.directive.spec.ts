import { Component, signal } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { FormsModule } from "@angular/forms";
import { AutoGrowDirective } from "./auto-grow.directive";

@Component({
  imports: [AutoGrowDirective, FormsModule],
  template: `
    <textarea id="input" wmAutoGrow singleLine (input)="seen.push($any($event.target).value)"></textarea>
    <textarea id="model" wmAutoGrow singleLine [(ngModel)]="text"></textarea>
    <textarea id="text" wmAutoGrow (input)="seen.push($any($event.target).value)"></textarea>
  `,
})
class HostComponent {
  seen: string[] = [];
  text = signal("");
}

describe("AutoGrowDirective", () => {
  let fixture: ComponentFixture<HostComponent>;

  /** Text of the clipboard at the cursor, as the browser does it. */
  const paste = (id: string, text: string): HTMLTextAreaElement => {
    const field = fixture.nativeElement.querySelector("#" + id) as HTMLTextAreaElement;
    field.setRangeText(text, field.selectionStart, field.selectionEnd, "end");
    field.dispatchEvent(new Event("input", { bubbles: true }));
    return field;
  };

  beforeEach(async () => {
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it("removes pasted line breaks before the owner sees the text", () => {
    expect(paste("input", "/foo\r\n").value).toBe("/foo");
    expect(fixture.componentInstance.seen).toEqual(["/foo"]);

    expect(paste("model", "/foo\n").value).toBe("/foo");
    expect(fixture.componentInstance.text()).toBe("/foo");
  });

  it("keeps the cursor behind the pasted text", () => {
    const field = paste("input", "/end");
    field.setSelectionRange(1, 1);

    paste("input", "\na\nb\n");

    expect(field.value).toBe("/abend");
    expect([field.selectionStart, field.selectionEnd]).toEqual([3, 3]);
  });

  it("keeps the line breaks of a text", () => {
    expect(paste("text", "a\nb").value).toBe("a\nb");
    expect(fixture.componentInstance.seen).toEqual(["a\nb"]);
  });
});
