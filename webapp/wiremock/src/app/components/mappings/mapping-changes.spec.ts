import { MappingChanges } from "./mapping-changes";
import { StubMapping } from "../../model/wiremock/stub-mapping";

describe("MappingChanges", () => {
  const mapping = (id: string, url = "/" + id): StubMapping =>
    new StubMapping().deserialize(<any>{
      id: id,
      uuid: id,
      request: { method: "GET", url: url },
      response: { status: 200 },
    });

  describe("merge", () => {
    it("collects ids of add and edit as upserts and of remove as removals", () => {
      const changes = MappingChanges.merge([
        { type: "mappings", action: "add", ids: ["a"] },
        { type: "mappings", action: "edit", ids: ["b"] },
        { type: "mappings", action: "remove", ids: ["c", "d"] },
      ]);

      expect(changes.full).toBeFalse();
      expect([...changes.upserts]).toEqual(["a", "b"]);
      expect([...changes.removals]).toEqual(["c", "d"]);
    });

    it("lets the latest change of an id win", () => {
      const changes = MappingChanges.merge([
        { type: "mappings", action: "add", ids: ["a"] },
        { type: "mappings", action: "remove", ids: ["a", "b"] },
        { type: "mappings", action: "add", ids: ["b"] },
      ]);

      expect([...changes.upserts]).toEqual(["b"]);
      expect([...changes.removals]).toEqual(["a"]);
    });

    for (const message of [
      { type: "mappings" },
      { type: "mappings", action: "reset" },
      { type: "mappings", action: "import" },
      { type: "mappings", action: "save" },
      { type: "mappings", action: "edit" },
      { type: "mappings", action: "edit", ids: [] },
      { type: "mappings", action: "something-new", ids: ["a"] },
    ]) {
      it(`asks for a full reload on ${JSON.stringify(message)}`, () => {
        const changes = MappingChanges.merge([{ type: "mappings", action: "add", ids: ["a"] }, message]);

        expect(changes.full).toBeTrue();
      });
    }

    it("asks for a full reload when too many mappings changed", () => {
      const ids = Array.from({ length: MappingChanges.MAX_TARGETED + 1 }, (_, i) => "id" + i);

      expect(MappingChanges.merge([{ type: "mappings", action: "edit", ids }]).full).toBeTrue();
    });

    it("full() asks for a full reload", () => {
      expect(MappingChanges.full().full).toBeTrue();
    });
  });

  describe("apply", () => {
    it("replaces edited mappings in place, prepends new ones and drops removed ones", () => {
      const current = [mapping("a"), mapping("b"), mapping("c")];
      const changes = MappingChanges.merge([
        { type: "mappings", action: "edit", ids: ["b"] },
        { type: "mappings", action: "add", ids: ["n"] },
        { type: "mappings", action: "remove", ids: ["c"] },
      ]);

      const result = changes.apply(current, [mapping("b", "/edited"), mapping("n")]);

      expect(result.map(m => m.getId())).toEqual(["n", "a", "b"]);
      expect(result[2].request.url).toBe("/edited");
      expect(result).not.toBe(current);
      expect(current.map(m => m.getId())).toEqual(["a", "b", "c"]);
    });

    it("treats an upsert that could not be loaded as removed", () => {
      const changes = MappingChanges.merge([{ type: "mappings", action: "edit", ids: ["a"] }]);

      expect(changes.apply([mapping("a"), mapping("b")], []).map(m => m.getId())).toEqual(["b"]);
    });
  });
});
