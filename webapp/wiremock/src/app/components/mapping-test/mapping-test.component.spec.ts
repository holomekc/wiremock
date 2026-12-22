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

  const field = (): HTMLTextAreaElement => fixture.nativeElement.querySelector("#wmTestRequest");
  const result = (): HTMLElement => fixture.nativeElement.querySelector(".wmResult");
  const send = () => {
    fixture.nativeElement.querySelector("#wmSend").click();
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
  };
  const type = (text: string) => {
    field().value = text;
    field().dispatchEvent(new Event("input"));
    fixture.detectChanges();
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

  it("sends the suggested request and shows the answer directly below Send", () => {
    send();

    expect(test).toHaveBeenCalledOnceWith("/a", "PUT", undefined, { "content-type": "application/json" });
    expect(result().textContent).toContain("200");
    expect(result().textContent).toContain("Matched");
    expect(result().compareDocumentPosition(field()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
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
      type("PUT /{a}");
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

      expect(result().textContent).toContain("200");
      expect(result().textContent).not.toMatch(/match/i);
    });
  });

  it("shows an answer with an error status", () => {
    const headers = new HttpHeaders({ "matched-stub-id": "a" });
    test.and.returnValue(throwError(() => new HttpErrorResponse({ status: 503, error: "down", headers })));

    send();

    expect(result().textContent).toContain("503");
    expect(result().textContent).toContain("Matched");
  });

  it("says when there is no answer or nothing to send", () => {
    test.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    send();
    expect(result().classList).toContain("wmBad");

    test.calls.reset();
    type("GET");
    send();
    expect(result().textContent).toBe("No URL");
    expect(test).not.toHaveBeenCalled();
  });

  it("keeps a typed request when the mapping is saved", () => {
    fixture.componentRef.setInput("stub", { request: { url: "/b" } });
    fixture.detectChanges();
    expect(field().value).toContain("/b");

    type("GET /mine");
    fixture.componentRef.setInput("stub", { request: { url: "/c" } });
    fixture.detectChanges();

    expect(field().value).toBe("GET /mine");
  });
});
