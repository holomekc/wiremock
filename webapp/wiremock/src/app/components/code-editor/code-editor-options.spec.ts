import { toMonacoLanguage, toMonacoOptions } from "./code-editor-options";

describe("code editor options", () => {
  describe("toMonacoLanguage", () => {
    it("keeps the languages the GUI uses", () => {
      ["json", "xml", "html", "yaml", "ini", "handlebars"].forEach(language =>
        expect(toMonacoLanguage(language)).toBe(language)
      );
    });

    it("maps text, unknown and missing languages to plaintext", () => {
      expect(toMonacoLanguage("text")).toBe("plaintext");
      expect(toMonacoLanguage("cobol")).toBe("plaintext");
      expect(toMonacoLanguage(undefined)).toBe("plaintext");
    });
  });

  describe("toMonacoOptions", () => {
    it("maps read-only to Monaco's read-only flags", () => {
      expect(toMonacoOptions({ readOnly: true })).toEqual(jasmine.objectContaining({ readOnly: true }));
      expect(toMonacoOptions({ readOnly: false })).toEqual(jasmine.objectContaining({ readOnly: false }));
      expect(toMonacoOptions({})).toEqual(jasmine.objectContaining({ readOnly: false }));
    });

    it("maps wrapping, line numbers and minimap", () => {
      expect(toMonacoOptions({ wrap: true, showLineNumbers: true, minimap: true })).toEqual(
        jasmine.objectContaining({ wordWrap: "on", lineNumbers: "on", minimap: { enabled: true } })
      );
      expect(toMonacoOptions({ wrap: false, showLineNumbers: false, minimap: false })).toEqual(
        jasmine.objectContaining({ wordWrap: "off", lineNumbers: "off", minimap: { enabled: false } })
      );
    });

    it("passes font settings through", () => {
      expect(toMonacoOptions({ fontSize: 12, fontFamily: "monospace" })).toEqual(
        jasmine.objectContaining({ fontSize: 12, fontFamily: "monospace" })
      );
    });

    it("keeps suggest and hover widgets visible inside modals and clipped containers", () => {
      expect(toMonacoOptions({})).toEqual(
        jasmine.objectContaining({ fixedOverflowWidgets: true, automaticLayout: true })
      );
    });
  });
});
