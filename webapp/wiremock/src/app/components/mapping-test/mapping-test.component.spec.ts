import { HttpErrorResponse, HttpHeaders, HttpResponse } from "@angular/common/http";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { of, throwError } from "rxjs";
import { delay } from "rxjs/operators";
import { WiremockService } from "../../services/wiremock.service";
import { WiremockTestingModule } from "../../testing/wiremock-testing.module";
import { MappingTestComponent } from "./mapping-test.component";

describe("MappingTestComponent", () => {
  let fixture: ComponentFixture<MappingTestComponent>;
  let test: jasmine.Spy;

  const el = <T extends HTMLElement = HTMLElement>(selector: string): T =>
    fixture.nativeElement.querySelector(selector);
  const url = () => el<HTMLTextAreaElement>("#wmTestUrl");
  const rows = () => Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll(".wmTestField[data-kind=header]"));
  const answerBand = () => el("wm-band[data-tone=response]").textContent;
  const result = (): HTMLElement => fixture.nativeElement.querySelector(".wmResult");
  const send = () => {
    el("#wmSend").click();
    update();
  };
  const update = () => {
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
  };
  const click = (selector: string) => {
    el(selector).click();
    update();
  };
  const type = (field: HTMLTextAreaElement | HTMLInputElement | HTMLSelectElement, text: string) => {
    field.value = text;
    field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? "change" : "input"));
    update();
  };
  const answer = (status: number, id?: string) =>
    of(new HttpResponse({ status, body: '{"a":1}', headers: new HttpHeaders(id ? { "matched-stub-id": id } : {}) }));

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [WiremockTestingModule] });
    test = spyOn(TestBed.inject(WiremockService), "test").and.returnValue(answer(200, "a"));
    fixture = TestBed.createComponent(MappingTestComponent);
    fixture.componentRef.setInput("stub", { request: { method: "PUT", url: "/a" } });
    fixture.componentRef.setInput("mappingId", "a");
    fixture.componentRef.setInput("titleOf", (id: string) => "Title " + id);
    fixture.detectChanges();
  });

  it("sends the suggested request and shows the answer", () => {
    send();

    expect(test).toHaveBeenCalledOnceWith("/a", "PUT", undefined, {});
    expect(answerBand()).toContain("200");
    expect(result().textContent).toContain("Matched");
  });

  it("scrolls to the answer, also to an error", async () => {
    const scroll = spyOn(Element.prototype, "scrollIntoView");
    send();
    await fixture.whenStable();
    expect(scroll).toHaveBeenCalledTimes(1);

    type(url(), "");
    send();
    await fixture.whenStable();
    expect(scroll).toHaveBeenCalledTimes(2);
  });

  it("sends what is in the fields", () => {
    type(el<HTMLSelectElement>("#wmTestMethod"), "POST");
    type(url(), "/b?c=1");
    click("#wmTestAddHeader");
    click("#wmTestAddHeader");
    type(rows()[0].querySelector("input")!, "X-A");
    type(rows()[0].querySelector("textarea")!, "1");
    type(rows()[1].querySelector("input")!, "X-B");
    fixture.componentInstance.request.body = "text";

    send();
    expect(test).toHaveBeenCalledOnceWith("/b?c=1", "POST", "text", { "X-A": "1", "X-B": "" });

    rows()[0].querySelector<HTMLElement>(".wmRemove")!.click();
    send();
    expect(test.calls.mostRecent().args[3]).toEqual({ "X-B": "" });
  });

  it("goes back to the suggested request", () => {
    expect(el("#wmTestReset")).toBeNull();
    type(url(), "/other");

    click("#wmTestReset");

    expect(url().value).toBe("/a");
    expect(el("#wmTestReset")).toBeNull();
  });

  it("links to the mapping that answered instead", () => {
    test.and.returnValue(answer(200, "b"));

    send();

    const link = result().querySelector("a")!;
    expect(result().textContent).toContain("No match");
    expect(link.getAttribute("href")).toBe("/mappings?active=b");
    expect(link.textContent).toBe("Title b");
  });

  describe("without the mapping in the answer, like from a proxied service", () => {
    const journal = (stubMapping: { uuid: string }, wasMatched = true) => ({
      requests: [
        { request: { method: "GET", url: "/other" }, stubMapping: { uuid: "x" } },
        { request: { method: "PUT", url: "/%7Ba%7D" }, stubMapping, wasMatched },
      ],
    });
    let getRequests: jasmine.Spy;

    beforeEach(() => {
      type(url(), "/{a}");
      test.and.returnValue(answer(200).pipe(delay(0)));
      getRequests = spyOn(TestBed.inject(WiremockService), "getRequests");
    });

    const sendAndWait = async () => {
      send();
      await fixture.whenStable();
      fixture.detectChanges();
    };

    it("looks it up in the journal", async () => {
      getRequests.and.returnValue(of(journal({ uuid: "a" })).pipe(delay(0)));

      await sendAndWait();

      expect(result().textContent).toContain("Matched");
    });

    it("says when no mapping matched", async () => {
      getRequests.and.returnValue(of(journal({ uuid: "none" }, false)));

      await sendAndWait();

      expect(result().textContent).toContain("No match");
      expect(result().querySelector("a")).toBeNull();
    });

    it("claims nothing without the journal", async () => {
      getRequests.and.returnValue(throwError(() => new Error("disabled")));

      await sendAndWait();

      expect(answerBand()).toContain("200");
      expect(result()).toBeNull();
    });
  });

  describe("checks", () => {
    const checks = () =>
      Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll(".wmChecks li")).map(item =>
        item.textContent!.replace(/\s+/g, " ").trim()
      );
    const setStub = (stub: object) => {
      fixture.componentRef.setInput("stub", stub);
      fixture.detectChanges();
    };

    it("follow the fields", () => {
      setStub({ request: { url: "/a", headers: { "X-Date": { before: "now" }, "X-A": { matches: "\\d" } } } });
      expect(rows()[0].querySelector("textarea")!.placeholder).toBe('before "now"');
      expect(checks()).toEqual(['Header "X-Date" before "now"', 'Method, URL, Header "X-A"']);

      type(rows()[1].querySelector("textarea")!, "x");
      expect(checks()).toContain('Header "X-A" matches "\\d"');

      type(url(), "/b");
      expect(checks()).toContain('URL url equalTo "/a"');
    });

    it("see no body in a GET, the browser does not send it", () => {
      setStub({ request: { method: "GET", url: "/a", bodyPatterns: [{ equalTo: "x" }] } });

      expect(checks()).toContain('Body equalTo "x"');
    });

    it("are done once the mapping matched", () => {
      setStub({ request: { method: "POST", url: "/a", bodyPatterns: [{ matchesJsonPath: "$.a" }] } });
      expect(checks()).toEqual(['Body matchesJsonPath "$.a"', "Method, URL"]);

      send();
      expect(checks()).toEqual(["Method, URL, Body"]);

      type(url(), "/b");
      expect(checks().length).toBe(3);
    });

    it("say that another mapping comes first", () => {
      test.and.returnValue(answer(200, "b"));
      send();
      expect(result().textContent).toContain("comes first");

      type(url(), "/b");
      send();
      expect(result().textContent).not.toContain("comes first");
    });

    it("tell that unsaved changes are not tested", () => {
      expect(checks()).toEqual(["Method, URL"]);
      fixture.componentRef.setInput("unsaved", true);
      fixture.detectChanges();

      expect(checks()[0]).toBe("Unsaved changes are not tested");
    });

    describe("with a scenario", () => {
      const stub = { scenarioName: "S", requiredScenarioState: "Paid", request: { url: "/a" } };
      let getScenarios: jasmine.Spy;
      const inState = (state: string) =>
        of({
          scenarios: [
            { name: "other", state: "Paid" },
            { name: "S", state },
          ],
        });

      beforeEach(() => {
        getScenarios = spyOn(TestBed.inject(WiremockService), "getScenarios").and.returnValue(
          inState("Started") as any
        );
      });

      it("set the state it needs", () => {
        const set = spyOn(TestBed.inject(WiremockService), "setScenario").and.returnValue(of({} as any));
        setStub(stub);
        update();
        expect(checks()[0]).toBe('Scenario S in state "Paid" now "Started" Set "Paid"');

        click("#wmTestSetState");

        expect(set).toHaveBeenCalledOnceWith("S", "Paid");
        expect(checks()).toEqual(["Method, URL, Scenario"]);
      });

      it("look again after sending", () => {
        getScenarios.and.returnValue(inState("Paid") as any);
        setStub(stub);
        update();
        expect(checks()).toEqual(["Method, URL, Scenario"]);

        getScenarios.and.returnValue(inState("Shipped") as any);
        send();

        expect(checks()[0]).toContain('now "Shipped"');
      });

      it("claim nothing when the state is unknown", () => {
        getScenarios.and.returnValue(throwError(() => new Error()));
        setStub(stub);
        update();

        expect(checks()[0]).toBe('Scenario S in state "Paid"');
        expect(el("#wmTestSetState")).toBeNull();
      });
    });
  });

  it("shows an answer with an error status", () => {
    const headers = new HttpHeaders({ "matched-stub-id": "a" });
    test.and.returnValue(throwError(() => new HttpErrorResponse({ status: 503, error: "down", headers })));

    send();

    expect(answerBand()).toContain("503");
    expect(result().textContent).toContain("Matched");
  });

  it("says when there is no answer or nothing to send", () => {
    test.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    send();
    expect(result().classList).toContain("wmBad");

    test.calls.reset();
    type(url(), "");
    send();
    expect(result().textContent).toBe("No URL");
    expect(test).not.toHaveBeenCalled();
  });

  it("keeps a typed request when the mapping is saved", () => {
    fixture.componentRef.setInput("stub", { request: { url: "/b" } });
    fixture.detectChanges();
    expect(url().value).toBe("/b");

    type(url(), "/mine");
    fixture.componentRef.setInput("stub", { request: { url: "/c" } });
    fixture.detectChanges();

    expect(url().value).toBe("/mine");
  });
});
