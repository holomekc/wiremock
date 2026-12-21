import { inject, TestBed } from "@angular/core/testing";

import { WebSocketMessage, WebSocketService } from "./web-socket.service";

describe("WebSocketService", () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [WebSocketService],
    });
  });

  it("should be created", inject([WebSocketService], (service: WebSocketService) => {
    expect(service).toBeTruthy();
  }));

  describe("parse", () => {
    it("reads a plain event name as type only", () => {
      expect(WebSocketService.parse("mappings")).toEqual({ type: "mappings" });
    });

    it("reads a mappings change with action and ids", () => {
      expect(WebSocketService.parse('{"type":"mappings","action":"edit","ids":["a","b"]}')).toEqual({
        type: "mappings",
        action: "edit",
        ids: ["a", "b"],
      });
    });

    it("keeps unknown or broken json as type", () => {
      expect(WebSocketService.parse("{broken")).toEqual({ type: "{broken" });
      expect(WebSocketService.parse('{"no":"type"}')).toEqual({ type: '{"no":"type"}' });
    });
  });

  describe("observe", () => {
    let service: WebSocketService;
    let received: MessageEvent[];
    let messages: WebSocketMessage[];

    const emit = (data: string) => (service as any).socket.subject.next({ data } as MessageEvent);

    beforeEach(inject([WebSocketService], (s: WebSocketService) => {
      service = s;
      received = [];
      messages = [];
      service.observe("mappings").subscribe(event => received.push(event));
      service.observeMessages("mappings").subscribe(message => messages.push(message));
    }));

    it("matches the old plain event and the new json event", () => {
      emit("mappings");
      emit('{"type":"mappings","action":"remove","ids":["a"]}');
      emit("matched");
      emit('{"type":"other"}');

      expect(received.length).toBe(2);
      expect(messages).toEqual([{ type: "mappings" }, { type: "mappings", action: "remove", ids: ["a"] }]);
    });
  });
});
