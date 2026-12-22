import { summaryOf, flagsOf } from "./item-summary";
import { StubMapping } from "./stub-mapping";
import { LoggedRequest } from "./logged-request";
import { ServeEvent } from "./serve-event";
import { File } from "./file";
import { TreeTestItem } from "../../components/tree-view/tree-test-items";

describe("item summary", () => {
  const mapping = (data: any): StubMapping =>
    new StubMapping().deserialize({
      uuid: "m1",
      request: { method: "GET", url: "/a" },
      response: { status: 200 },
      ...data,
    });

  it("shows name, method, url and status of a mapping", () => {
    expect(summaryOf(mapping({ name: "Get a" }))).toEqual({ name: "Get a", method: "GET", url: "/a", status: 200 });
  });

  it("finds the url in every url matcher", () => {
    for (const key of ["url", "urlPattern", "urlPath", "urlPathPattern", "urlPathTemplate"]) {
      expect(summaryOf(mapping({ request: { method: "GET", [key]: "/x" } })).url)
        .withContext(key)
        .toBe("/x");
    }
  });

  it("notes the SOAP operations of a mapping", () => {
    const matchesXPath = "/soap:Envelope/soap:Body/inv:GetInvoice";
    const item = mapping({ request: { method: "POST", url: "/ws", bodyPatterns: [{ matchesXPath }] } });

    // same text as the old subtitle
    expect(item.getSubtitle()).toContain(summaryOf(item).note!);
    expect(summaryOf(item).note).toBe("GetInvoice");
  });

  it("marks an unmatched request", () => {
    const request = new LoggedRequest().deserialize({ id: "r", url: "/a?b=1", method: "GET", loggedDate: 0 } as any);

    const summary = summaryOf(request);

    expect(summary).toEqual(jasmine.objectContaining({ method: "GET", url: "/a?b=1", wrap: true, noMatch: true }));
    expect(summary.time).toMatch(/^\d\d:\d\d:\d\d$/);
  });

  it("shows url, status and mapping name of a matched request", () => {
    const event = (stubMapping?: any, status = 200) =>
      new ServeEvent().deserialize({
        id: "e",
        request: { url: "/a", method: "GET", loggedDate: 0 },
        stubMapping,
        responseDefinition: {},
        response: { status },
      } as any);

    expect(summaryOf(event({ name: "Get a", request: {}, response: {} }))).toEqual(
      jasmine.objectContaining({ method: "GET", url: "/a", status: 200, note: "Get a", ok: true })
    );
    expect(summaryOf(event({ request: {}, response: {} }, 500)).ok).toBeFalse();
    expect(summaryOf(event()).note).toBe("Passed through");
  });

  it("falls back to title and subtitle", () => {
    expect(summaryOf(new File("a/b.json"))).toEqual({ text: "b.json" });
    expect(summaryOf(new TreeTestItem("x"))).toEqual({ text: "title-x", note: "subtitle-x" });
  });

  it("collects the flags", () => {
    const item = mapping({
      priority: 1,
      persistent: true,
      response: { status: 200, bodyFileName: "a.json" },
      metadata: { "wiremock-gui": { comment: "one\ntwo" } },
    });

    expect(flagsOf(item)).toEqual({ priority: "high", comment: "one …", file: true, persistent: true });
    expect(flagsOf(mapping({ priority: 9 }))).toEqual({ priority: "low" });
    expect(flagsOf(mapping({}))).toEqual({});
  });
});
