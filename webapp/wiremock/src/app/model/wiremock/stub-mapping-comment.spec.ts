import { StubMapping } from "./stub-mapping";
import { UtilService } from "../../services/util.service";
import { MappingHelperService } from "../../components/mappings/mapping-helper.service";

describe("StubMapping comment", () => {
  const mapping = (metadata?: any): StubMapping =>
    new StubMapping().deserialize(<any>{
      uuid: "a",
      request: { method: "GET", url: "/a" },
      response: { status: 200 },
      metadata,
    });

  it("is stored next to the folder in the gui metadata", () => {
    expect(UtilService.COMMENT_KEY).toBe("comment");
    expect(mapping({ "wiremock-gui": { folder: "/x", comment: "Hello\nworld" } }).getComment()).toBe("Hello\nworld");
  });

  it("is undefined without metadata, gui metadata or comment", () => {
    expect(mapping().getComment()).toBeUndefined();
    expect(mapping({ other: 1 }).getComment()).toBeUndefined();
    expect(mapping({ "wiremock-gui": { folder: "/x" } }).getComment()).toBeUndefined();
  });

  it("treats a blank comment as no comment", () => {
    expect(mapping({ "wiremock-gui": { comment: "  \n " } }).getComment()).toBeUndefined();
  });

  it("is found by the full text search", () => {
    const items = [mapping({ "wiremock-gui": { comment: "legacy checkout flow" } }), mapping()];

    expect(UtilService.deepSearch(items, "checkout", false)).toEqual([items[0]]);
    expect(UtilService.deepSearch(items, "CHECKOUT", false)).toEqual([items[0]]);
  });

  describe("first line", () => {
    it("is the comment itself for a single line", () => {
      expect(UtilService.firstLine("only line")).toBe("only line");
    });

    it("marks that more lines follow", () => {
      expect(UtilService.firstLine("first\nsecond")).toBe("first …");
      expect(UtilService.firstLine("first\r\nsecond")).toBe("first …");
    });

    it("skips leading empty lines", () => {
      expect(UtilService.firstLine("\n\nfirst")).toBe("first");
    });

    it("is undefined without text", () => {
      expect(UtilService.firstLine(undefined)).toBeUndefined();
    });
  });

  describe("helperSetComment", () => {
    it("adds the comment and keeps the folder", () => {
      const result = MappingHelperService.helperSetComment(
        <any>{ metadata: { "wiremock-gui": { folder: "/x" }, other: 1 } },
        "note"
      );

      expect(result!.metadata).toEqual({ "wiremock-gui": { folder: "/x", comment: "note" }, other: 1 });
    });

    it("creates the metadata when missing", () => {
      const result = MappingHelperService.helperSetComment(<any>{}, "note");

      expect(result!.metadata).toEqual({ "wiremock-gui": { comment: "note" } });
    });

    it("removes a blank comment and empty gui metadata", () => {
      expect(
        MappingHelperService.helperSetComment(<any>{ metadata: { "wiremock-gui": { comment: "old" }, o: 1 } }, " ")!
          .metadata
      ).toEqual({ o: 1 });
      expect(
        MappingHelperService.helperSetComment(
          <any>{ metadata: { "wiremock-gui": { folder: "/x", comment: "o" } } },
          ""
        )!.metadata
      ).toEqual({ "wiremock-gui": { folder: "/x" } });
    });

    it("removes empty metadata entirely", () => {
      const result = MappingHelperService.helperSetComment(<any>{ metadata: { "wiremock-gui": { comment: "o" } } }, "");

      expect(result!.metadata).toBeUndefined();
    });

    it("does nothing without mapping", () => {
      expect(MappingHelperService.helperSetComment(undefined, "x")).toBeUndefined();
    });
  });

  describe("helperAddComment", () => {
    it("adds a placeholder comment once", () => {
      const result = MappingHelperService.helperAddComment(<any>{ metadata: { "wiremock-gui": { folder: "/x" } } });

      expect(result!.metadata["wiremock-gui"].folder).toBe("/x");
      expect(result!.metadata["wiremock-gui"].comment).toEqual(jasmine.any(String));
      expect(result!.metadata["wiremock-gui"].comment.length).toBeGreaterThan(0);
    });

    it("keeps an existing comment", () => {
      const result = MappingHelperService.helperAddComment(<any>{ metadata: { "wiremock-gui": { comment: "mine" } } });

      expect(result!.metadata["wiremock-gui"].comment).toBe("mine");
    });
  });
});
