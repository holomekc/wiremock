import { UtilService } from "../../services/util.service";
import { StubMapping } from "./stub-mapping";

describe("StubMapping raw JSON", () => {
  const raw = {
    id: "a",
    uuid: "a",
    unknown: { b: 1 },
    request: { method: "GET", url: "/a", basicAuth: { username: "u" } },
    response: { status: 200, extra: "only-in-raw" },
  };

  it("keeps the fields the class drops", () => {
    expect(new StubMapping().deserialize(raw as any).getRaw()).toEqual(raw);
  });

  it("stays out of the code and the search", () => {
    const mapping = new StubMapping().deserialize(raw as any);

    expect(mapping.getCode()).not.toContain("_raw");
    expect(Object.keys(mapping)).not.toContain("_raw");
    expect(UtilService.deepSearch([mapping], "unknown", false)).toEqual([]);
  });
});
