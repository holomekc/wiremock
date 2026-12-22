import { MappingTransfer } from "./mapping-transfer";

describe("MappingTransfer", () => {
  const raw = (id: string, extra: any = {}) => ({ id, uuid: id, request: { url: "/" + id }, ...extra });

  describe("export", () => {
    it("puts all mappings into the import format", () => {
      const mappings = [raw("a"), raw("b")];

      expect(MappingTransfer.exportBody(mappings)).toEqual({ mappings });
    });

    it("keeps only the given ids in their order", () => {
      const mappings = [raw("a"), raw("b"), raw("c")];

      expect(MappingTransfer.exportBody(mappings, ["c", "a"])).toEqual({ mappings: [raw("a"), raw("c")] });
    });

    it("matches by uuid when a mapping has no id", () => {
      const mapping = { uuid: "u", request: {} };

      expect(MappingTransfer.exportBody([mapping], ["u"]).mappings).toEqual([mapping]);
    });

    it("names the file with scope and local date", () => {
      const date = new Date(2026, 0, 5, 23, 59);

      expect(MappingTransfer.exportFileName("all", date)).toBe("wiremock-mappings-all-2026-01-05.json");
    });

    it("makes the scope file name safe", () => {
      const date = new Date(2026, 11, 21);

      expect(MappingTransfer.exportFileName("/team a/service:b/", date)).toBe(
        "wiremock-mappings-team-a-service-b-2026-12-21.json"
      );
      expect(MappingTransfer.exportFileName("  ", date)).toBe("wiremock-mappings-2026-12-21.json");
    });
  });

  describe("parse import", () => {
    it("reads the import format", () => {
      expect(MappingTransfer.parseImport(JSON.stringify({ mappings: [raw("a")] }))).toEqual([raw("a")]);
    });

    it("reads the result of GET /__admin/mappings", () => {
      expect(MappingTransfer.parseImport(JSON.stringify({ mappings: [raw("a")], meta: { total: 1 } }))).toEqual([
        raw("a"),
      ]);
    });

    it("reads an array of mappings", () => {
      expect(MappingTransfer.parseImport(JSON.stringify([raw("a"), raw("b")]))).toEqual([raw("a"), raw("b")]);
    });

    it("reads a single mapping file", () => {
      const single = { request: { url: "/x" }, response: { status: 200 } };

      expect(MappingTransfer.parseImport(JSON.stringify(single))).toEqual([single]);
    });

    it("keeps numbers as they are written", () => {
      const file = '[{"response":{"jsonBody":{"id":12345678901234567890,"price":1.0}}}]';

      expect(JSON.stringify(MappingTransfer.parseImport(file))).toBe(file);
    });

    it("explains invalid json", () => {
      expect(() => MappingTransfer.parseImport("{ nope")).toThrowError(/not valid JSON/);
    });

    it("explains a file without mappings", () => {
      expect(() => MappingTransfer.parseImport(JSON.stringify({ foo: 1 }))).toThrowError(/No mappings found/);
      expect(() => MappingTransfer.parseImport(JSON.stringify({ mappings: [] }))).toThrowError(/No mappings found/);
      expect(() => MappingTransfer.parseImport("42")).toThrowError(/No mappings found/);
    });

    it("names an entry that is not a mapping", () => {
      expect(() => MappingTransfer.parseImport(JSON.stringify({ mappings: [raw("a"), "x"] }))).toThrowError(
        /Entry 2 is not a mapping/
      );
    });
  });

  describe("preview", () => {
    it("counts new mappings and conflicts by id", () => {
      const preview = MappingTransfer.preview([raw("a"), raw("b"), { request: {} }], ["b", "c", "d"]);

      expect(preview.total).toBe(3);
      expect(preview.conflicts).toEqual(["b"]);
      expect(preview.added).toBe(2);
      expect(preview.notInImport).toEqual(["c", "d"]);
    });

    it("uses the uuid when there is no id", () => {
      const preview = MappingTransfer.preview([{ uuid: "c", request: {} }], ["c"]);

      expect(preview.conflicts).toEqual(["c"]);
      expect(preview.notInImport).toEqual([]);
    });
  });

  it("builds the import request with both options", () => {
    const mappings = [raw("a")];

    expect(MappingTransfer.importBody(mappings, { duplicatePolicy: "IGNORE", deleteAllNotInImport: true })).toEqual({
      mappings,
      importOptions: { duplicatePolicy: "IGNORE", deleteAllNotInImport: true },
    });
  });
});
