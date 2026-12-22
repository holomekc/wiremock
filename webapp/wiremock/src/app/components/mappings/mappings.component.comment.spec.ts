import { NgbModal } from "@ng-bootstrap/ng-bootstrap";

import { MappingsComponent } from "./mappings.component";
import { WiremockService } from "../../services/wiremock.service";
import { WebSocketService } from "../../services/web-socket.service";
import { MessageService } from "../message/message.service";
import { TabSelectionService } from "../../services/tab-selection.service";
import { AutoRefreshService } from "../../services/auto-refresh.service";

describe("MappingsComponent comment helper", () => {
  it("adds a comment to the mapping in the editor", () => {
    const component = new MappingsComponent(
      {} as WiremockService,
      {} as WebSocketService,
      jasmine.createSpyObj<MessageService>("MessageService", ["setMessage"]),
      {} as TabSelectionService,
      {} as AutoRefreshService,
      {} as NgbModal
    );
    component.editorText = JSON.stringify({ request: { url: "/a" }, metadata: { "wiremock-gui": { folder: "/f" } } });

    component.helpersAddComment();

    const edited = JSON.parse(component.editorText!);
    expect(edited.request.url).toBe("/a");
    expect(edited.metadata["wiremock-gui"].folder).toBe("/f");
    expect(edited.metadata["wiremock-gui"].comment).toEqual(jasmine.any(String));
  });
});
