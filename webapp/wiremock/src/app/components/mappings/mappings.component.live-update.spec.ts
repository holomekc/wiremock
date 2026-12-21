import { fakeAsync, tick } from "@angular/core/testing";
import { of, Subject, throwError } from "rxjs";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";

import { MappingsComponent } from "./mappings.component";
import { WiremockService } from "../../services/wiremock.service";
import { WebSocketMessage, WebSocketService } from "../../services/web-socket.service";
import { MessageService } from "../message/message.service";
import { TabSelectionService } from "../../services/tab-selection.service";
import { AutoRefreshService } from "../../services/auto-refresh.service";

describe("MappingsComponent live updates", () => {
  let component: MappingsComponent;
  let wiremockService: jasmine.SpyObj<WiremockService>;
  let messages: Subject<WebSocketMessage>;
  let autoRefresh: boolean;

  const raw = (id: string, url = "/" + id): any => ({
    id: id,
    uuid: id,
    request: { method: "GET", url: url },
    response: { status: 200 },
  });

  const ids = () => component.result?.mappings.map(m => m.getId());

  const send = (message: WebSocketMessage) => {
    messages.next(message);
    tick(200);
  };

  beforeEach(fakeAsync(() => {
    messages = new Subject();
    autoRefresh = true;
    wiremockService = jasmine.createSpyObj<WiremockService>("WiremockService", [
      "getProxyConfig",
      "getMappings",
      "getMapping",
    ]);
    wiremockService.getProxyConfig.and.returnValue(of({ proxyConfig: {} } as any));
    wiremockService.getMappings.and.returnValue(of({ mappings: [raw("a"), raw("b")], meta: { total: 2 } } as any));

    component = new MappingsComponent(
      wiremockService,
      { observeMessages: () => messages.asObservable() } as unknown as WebSocketService,
      jasmine.createSpyObj<MessageService>("MessageService", ["setMessage"]),
      {} as TabSelectionService,
      { isAutoRefreshEnabled: () => autoRefresh } as AutoRefreshService,
      {} as NgbModal
    );
    component.ngOnInit();
    tick();
    wiremockService.getMappings.calls.reset();
  }));

  afterEach(() => component.ngOnDestroy());

  it("loads all mappings initially", () => {
    expect(ids()).toEqual(["a", "b"]);
  });

  it("loads only the edited mapping and swaps it in", fakeAsync(() => {
    const before = component.result;
    const beforeMappings = component.result?.mappings;
    wiremockService.getMapping.and.returnValue(of(raw("b", "/edited")));

    send({ type: "mappings", action: "edit", ids: ["b"] });

    expect(wiremockService.getMapping).toHaveBeenCalledOnceWith("b");
    expect(wiremockService.getMappings).not.toHaveBeenCalled();
    expect(ids()).toEqual(["a", "b"]);
    expect(component.result?.mappings[1].request.url).toBe("/edited");
    expect(component.result).not.toBe(before);
    // OnPush tree view only re-renders on a new items array
    expect(component.result?.mappings).not.toBe(beforeMappings);
    expect(beforeMappings?.map(m => m.request.url)).toEqual(["/a", "/b"]);
  }));

  it("puts an added mapping first", fakeAsync(() => {
    const beforeMappings = component.result?.mappings;
    wiremockService.getMapping.and.returnValue(of(raw("n")));

    send({ type: "mappings", action: "add", ids: ["n"] });

    expect(ids()).toEqual(["n", "a", "b"]);
    expect(component.result?.mappings).not.toBe(beforeMappings);
    expect(beforeMappings?.length).toBe(2);
    expect(wiremockService.getMappings).not.toHaveBeenCalled();
  }));

  it("drops a removed mapping without asking the server", fakeAsync(() => {
    const beforeMappings = component.result?.mappings;

    send({ type: "mappings", action: "remove", ids: ["a"] });

    expect(ids()).toEqual(["b"]);
    expect(component.result?.mappings).not.toBe(beforeMappings);
    expect(beforeMappings?.length).toBe(2);
    expect(wiremockService.getMapping).not.toHaveBeenCalled();
    expect(wiremockService.getMappings).not.toHaveBeenCalled();
  }));

  it("merges a burst of events into one round", fakeAsync(() => {
    wiremockService.getMapping.and.callFake((id: string) => of(raw(id)));

    messages.next({ type: "mappings", action: "add", ids: ["x"] });
    messages.next({ type: "mappings", action: "edit", ids: ["x"] });
    messages.next({ type: "mappings", action: "remove", ids: ["b"] });
    tick(200);

    expect(wiremockService.getMapping).toHaveBeenCalledOnceWith("x");
    expect(ids()).toEqual(["x", "a"]);
  }));

  for (const message of [
    { type: "mappings" },
    { type: "mappings", action: "reset" },
    { type: "mappings", action: "import" },
  ]) {
    it(`reloads everything on ${JSON.stringify(message)}`, fakeAsync(() => {
      wiremockService.getMappings.and.returnValue(of({ mappings: [raw("c")], meta: { total: 1 } } as any));

      send(message);

      expect(wiremockService.getMappings).toHaveBeenCalledTimes(1);
      expect(wiremockService.getMapping).not.toHaveBeenCalled();
      expect(ids()).toEqual(["c"]);
    }));
  }

  it("falls back to a full reload when a single mapping cannot be loaded", fakeAsync(() => {
    wiremockService.getMapping.and.returnValue(throwError(() => new Error("boom")));

    send({ type: "mappings", action: "edit", ids: ["b"] });

    expect(wiremockService.getMappings).toHaveBeenCalledTimes(1);
  }));

  it("ignores events while auto refresh is off", fakeAsync(() => {
    autoRefresh = false;

    send({ type: "mappings", action: "remove", ids: ["a"] });

    expect(ids()).toEqual(["a", "b"]);
  }));
});
