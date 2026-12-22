import { StubJson } from "../../model/stub-form/json-tree";
import { MappingEditor } from "./mapping-editor";

describe("MappingEditor", () => {
  const source = (): StubJson => ({ id: "a", name: "n", request: { url: "/a", odd: 1 }, response: { status: 200 } });

  it("is dirty only while something differs", () => {
    const editor = new MappingEditor(source());
    expect(editor.dirty).toBeFalse();

    editor.form.setUrl("/b");
    expect(editor.dirty).toBeTrue();

    editor.form.setUrl("/a");
    expect(editor.dirty).toBeFalse();
  });

  it("is dirty with text that is not in the draft yet", () => {
    const editor = new MappingEditor(source());

    editor.form.setNumber("status", "x");

    expect(editor.dirty).toBeTrue();
    expect(editor.error).toBe("Status: not a number");
  });

  it("shows one draft as form and JSON", () => {
    const editor = new MappingEditor(source());
    editor.form.setUrl("/b");

    editor.setView("JSON");
    expect(JSON.parse(editor.json).request).toEqual({ url: "/b", odd: 1 });

    editor.setJson('{"id":"a","request":{"url":"/c"}}');
    editor.setView("Form");
    expect(editor.form.url()).toBe("/c");
    expect(editor.dirty).toBeTrue();
  });

  it("keeps invalid JSON, blocks saving and stays in the view", () => {
    const editor = new MappingEditor(source());
    editor.setView("JSON");

    editor.setJson("{ oops");
    editor.setView("Form");

    expect(editor.view).toBe("JSON");
    expect(editor.json).toBe("{ oops");
    expect(editor.error).toBe("Invalid JSON");
    expect(editor.dirty).toBeTrue();
  });

  it("does not leave the form while text would get lost", () => {
    const editor = new MappingEditor(source());
    editor.form.setNumber("status", "x");

    editor.setView("JSON");

    expect(editor.view).toBe("Form");
  });

  it("updates the JSON after a change in the head", () => {
    const editor = new MappingEditor(source());
    editor.setView("JSON");

    editor.form.setText("name", "new");
    editor.headChanged();

    expect(JSON.parse(editor.json).name).toBe("new");
  });

  it("discards everything", () => {
    const editor = new MappingEditor(source(), false);
    editor.form.setNumber("status", "x");
    editor.form.setUrl("/b");
    editor.proxyOn = true;

    editor.discard();

    expect(editor.dirty).toBeFalse();
    expect(editor.form.url()).toBe("/a");
    expect(editor.form.text("status")).toBe("200");
    expect(editor.proxyOn).toBeFalse();
  });

  it("counts the proxy switch only with a proxy", () => {
    const editor = new MappingEditor(source());
    editor.proxyOn = false;
    expect(editor.dirty).toBeFalse();

    const proxy = new MappingEditor({ response: { proxyBaseUrl: "http://a" } });
    proxy.proxyOn = false;
    expect(proxy.dirty).toBeTrue();
    expect(proxy.contentDirty).toBeFalse();
  });

  describe("after saving", () => {
    it("takes the answer of the server", () => {
      const editor = new MappingEditor({ request: {}, response: {} }, true, {});
      const sent = editor.draft.text;

      editor.saved({ id: "x", request: {}, response: {}, added: 1 }, true, sent);

      expect(editor.id).toBe("x");
      expect(editor.dirty).toBeFalse();
      expect(JSON.parse(editor.draft.text).added).toBe(1);
    });

    it("keeps what was typed in the meantime", () => {
      const editor = new MappingEditor({ request: { url: "/" }, response: {} }, true, {});
      const sent = editor.draft.text;
      editor.form.setUrl("/more");

      editor.saved({ id: "x", request: { url: "/" }, response: {} }, true, sent);

      expect(editor.dirty).toBeTrue();
      expect(editor.form.url()).toBe("/more");
      expect(editor.id).toBe("x");
      editor.form.setUrl("/");
      expect(editor.dirty).toBeFalse();
    });
  });
});
