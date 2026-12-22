import { ChangeDetectionStrategy, Component, ViewChild } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { BehaviorSubject } from "rxjs";
import { CodeEditorComponent, CodeEditorSchema } from "./code-editor.component";
import { CodeEditorOptions } from "./code-editor-options";
import { MonacoLoaderService, MONACO_THEMES } from "../../services/monaco/monaco-loader.service";
import { STUB_MAPPING_FILE_MATCH, STUB_MAPPING_SCHEMA_URL } from "../../services/monaco/stub-mapping-schema.service";
import { Theme, ThemeService } from "../../services/theme.service";
import { FakeMonaco } from "../../testing/fake-monaco";

@Component({
  template: `<wm-code-editor
    #editor
    [raw]="raw"
    [code]="code"
    [language]="language"
    [options]="options"
    [schema]="schema"
    (valueChange)="changes.push($event)"></wm-code-editor>`,
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
class HostComponent {
  @ViewChild("editor") editor!: CodeEditorComponent;
  raw = false;
  code: string | undefined = '{"a":1}';
  language = "json";
  options: CodeEditorOptions = { readOnly: false };
  schema?: CodeEditorSchema;
  changes: string[] = [];
}

class FakeThemeService {
  changes$ = new BehaviorSubject<Theme>("dark");
  resolved: "light" | "dark" = "dark";

  getPreferredResolvedTheme() {
    return this.resolved;
  }
}

describe("CodeEditorComponent", () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let fake: FakeMonaco;
  let theme: FakeThemeService;
  let http: HttpTestingController;
  let loadMonaco: () => Promise<unknown>;

  const stubMappingSuffix = STUB_MAPPING_FILE_MATCH.replace("*", "");

  const render = async (configure: (host: HostComponent) => void = () => undefined) => {
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    configure(host);
    fixture.detectChanges();
    await fixture.whenStable();
  };

  const update = async (change: (host: HostComponent) => void) => {
    change(host);
    fixture.detectChanges();
    await fixture.whenStable();
  };

  beforeEach(async () => {
    fake = new FakeMonaco();
    theme = new FakeThemeService();
    loadMonaco = () => Promise.resolve(fake.monacoApi);
    await TestBed.configureTestingModule({
      declarations: [CodeEditorComponent, HostComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MonacoLoaderService, useValue: { load: () => loadMonaco() } },
        { provide: ThemeService, useValue: theme },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it("creates one Monaco editor with the prettified code and language", async () => {
    await render();

    expect(fake.editors.length).toBe(1);
    expect(fake.editor.getValue()).toBe('{\n  "a": 1\n}');
    expect(fake.editor.getModel().languageId).toBe("json");
    expect(fake.editor.element).toBe(fixture.nativeElement.querySelector(".editor"));
  });

  it("maps the GUI's text language to plaintext", async () => {
    await render(h => (h.language = "text"));
    expect(fake.editor.getModel().languageId).toBe("plaintext");
  });

  it("switches the language of the model", async () => {
    await render();
    await update(h => (h.language = "xml"));
    expect(fake.editor.getModel().languageId).toBe("xml");
  });

  it("shows new code set by the parent", async () => {
    await render();
    await update(h => (h.code = "plain text"));
    expect(fake.editor.getValue()).toBe("plain text");
    expect(host.editor.getCode()).toBe("plain text");
  });

  it("emits user edits and returns them from getCode", async () => {
    await render();
    fake.editor.type('{"b":2}');

    expect(host.changes[host.changes.length - 1]).toBe('{"b":2}');
    expect(host.editor.getCode()).toBe('{"b":2}');
  });

  it("does not overwrite user edits when the parent echoes them back", async () => {
    await render();
    fake.editor.type('{"b":2}');
    const setValue = spyOn(fake.editor, "setValue").and.callThrough();

    await update(h => (h.code = '{"b":2}'));

    expect(setValue).not.toHaveBeenCalled();
  });

  describe("text the editor cannot keep", () => {
    const BOM = "\uFEFF";
    const texts = {
      "a byte order mark": BOM + "a\nb",
      "\\r\\n": "a\r\nb\r\n",
      "\\r": "a\rb",
      "mixed line ends": "a\r\nb\nc\rd",
      "one line": "a",
    };
    const last = () => host.changes[host.changes.length - 1];

    const renderRaw = (code: string) =>
      render(h => {
        h.raw = true;
        h.code = code;
      });

    for (const [name, text] of Object.entries(texts)) {
      it(`is no edit when it is set: ${name}`, async () => {
        await renderRaw(text);
        await update(h => (h.code = "other"));
        await update(h => (h.code = text));

        expect(host.changes).toEqual([]);
        expect(host.editor.getCode()).toBe(text);
      });

      it(`only changes where the user edits: ${name}`, async () => {
        await renderRaw("other");
        await update(h => (h.code = text));
        const model = fake.editor.getModel();
        const shown = model.value;

        model.edit(shown.length, shown.length, "x");
        expect(last()).toBe(text + "x");
        model.edit(0, 1, "yy");
        expect(last()).toBe(text.replace("a", "yy") + "x");
        expect(host.editor.getCode()).toBe(last());

        model.edit(0, model.value.length, shown);
        expect(last()).withContext("undone").toBe(text);
      });
    }

    it("removes exactly the line end the user removes", async () => {
      await renderRaw(BOM + "a\r\nb\nc\r\nd");
      const model = fake.editor.getModel();

      model.edit(1, model.value.indexOf("b"), "");

      expect(last()).toBe(BOM + "ab\nc\r\nd");
    });

    it("keeps the text when two line ends become one", async () => {
      await renderRaw("a\rx\nb\r\nc");
      const model = fake.editor.getModel();

      model.edit(model.value.indexOf("x"), model.value.indexOf("x") + 1, "");
      model.edit(model.value.length, model.value.length, "!");

      expect(last().split(/\r\n|\r|\n/)).toEqual(["a", "", "b", "c!"]);
    });

    it("does not set it again on refresh", async () => {
      await renderRaw(BOM + "a\r\nb\nc");
      const setValue = spyOn(fake.editor, "setValue").and.callThrough();

      host.editor.refresh();
      fake.editor.getModel().edit(0, 0, "x");
      host.editor.refresh();

      expect(setValue).not.toHaveBeenCalled();
    });

    it("starts new lines with \\n on every system", async () => {
      await renderRaw("a");
      fake.editor.getModel().edit(1, 1, "\r\nb");
      expect(last()).toBe("a\nb");

      await update(h => (h.code = "c"));
      fake.editor.getModel().edit(1, 1, "\nd");
      expect(last()).toBe("c\nd");
    });
  });

  it("refresh shows the current code again", async () => {
    await render();
    fake.editor.getModel().value = "stale";

    host.editor.refresh();

    expect(fake.editor.getValue()).toBe('{\n  "a": 1\n}');
  });

  it("applies the read-only option and follows changes of it", async () => {
    await render(h => (h.options = { readOnly: true }));
    expect(fake.editor.options["readOnly"]).toBeTrue();

    await update(h => (h.options = { readOnly: false }));
    expect(fake.editor.options["readOnly"]).toBeFalse();
  });

  it("uses the theme of the ThemeService and follows its changes", async () => {
    await render();
    expect(fake.themes[fake.themes.length - 1]).toBe(MONACO_THEMES.dark);

    theme.resolved = "light";
    theme.changes$.next("light");
    expect(fake.themes[fake.themes.length - 1]).toBe(MONACO_THEMES.light);
  });

  it("stops following the theme once destroyed", async () => {
    await render();
    fixture.destroy();
    const themeChanges = fake.themes.length;

    theme.changes$.next("light");

    expect(fake.themes.length).toBe(themeChanges);
  });

  it("disposes editor and model on destroy", async () => {
    await render();
    const editor = fake.editor;
    fixture.destroy();

    expect(editor.disposed).toBeTrue();
    expect(editor.getModel().disposed).toBeTrue();
  });

  it("does not create an editor when destroyed before Monaco finished loading", async () => {
    let resolveLoad!: (api: unknown) => void;
    loadMonaco = () => new Promise(resolve => (resolveLoad = resolve));
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    fixture.destroy();

    resolveLoad(fake.monacoApi);
    await new Promise(resolve => setTimeout(resolve));

    expect(fake.editors.length).toBe(0);
  });

  it("keeps code set before Monaco finished loading", async () => {
    let resolveLoad!: (api: unknown) => void;
    loadMonaco = () => new Promise(resolve => (resolveLoad = resolve));
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
    host.code = "late";
    fixture.detectChanges();

    resolveLoad(fake.monacoApi);
    await fixture.whenStable();

    expect(fake.editor.getValue()).toBe("late");
    expect(host.editor.getCode()).toBe("late");
  });

  it("lays the editor out on resize", async () => {
    await render();
    host.editor.resize();
    expect(fake.editor.layoutCalls).toBeGreaterThan(0);
  });

  describe("stub mapping schema", () => {
    it("registers the schema and gives the model a URI the schema matches", async () => {
      await render(h => (h.schema = "stub-mapping"));
      http.expectOne(STUB_MAPPING_SCHEMA_URL).flush({ definitions: {} });
      await fixture.whenStable();

      expect(fake.editor.getModel().uri?.endsWith(stubMappingSuffix)).toBeTrue();
      expect(fake.jsonDefaults.setCalls).toBe(1);
    });

    it("leaves bodies and other editors without schema", async () => {
      await render();

      http.expectNone(STUB_MAPPING_SCHEMA_URL);
      expect(fake.editor.getModel().uri?.endsWith(stubMappingSuffix) ?? false).toBeFalse();
    });
  });
});
