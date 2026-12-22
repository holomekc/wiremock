import { FileDraft } from "./file-draft";

describe("FileDraft", () => {
  it("is dirty while the text differs, whatever the line breaks", () => {
    const draft = FileDraft.of("a.txt", "a\r\nb\n");
    draft.text = "a\nb\n";
    expect(draft.dirty).toBeFalse();
    draft.text = "a\nc\n";
    expect(draft.dirty).toBeTrue();
    draft.discard();
    expect(draft.dirty).toBeFalse();
  });

  it("breaks a single line, but only if nothing else changes", () => {
    expect(FileDraft.of("a.json", '{"a":1}').text).toBe('{\n  "a": 1\n}');
    expect(FileDraft.of("a.json", '{"id":12345678901234567890}').text).toBe('{"id":12345678901234567890}');
    expect(FileDraft.of("a.json", '{\n"a":1}').text).toBe('{\n"a":1}');
    expect(FileDraft.of("a.txt", "just text").text).toBe("just text");
  });

  it("knows binary content", () => {
    expect(FileDraft.of("a.png", "\uFFFDPNG").binary).toBeTrue();
    expect(FileDraft.of("a.txt", "über").binary).toBeFalse();
  });

  it("is dirty as a new file until it is saved", () => {
    const draft = FileDraft.create("a.txt");
    expect(draft.isNew && draft.dirty).toBeTrue();
    draft.savedAs("");
    expect(draft.isNew || draft.dirty).toBeFalse();
  });
});
