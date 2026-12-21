import { EMPTY, of } from "rxjs";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { Router } from "@angular/router";

import { ConfirmDialogComponent } from "../dialogs/confirm-dialog/confirm-dialog.component";
import { WiremockService } from "../services/wiremock.service";
import { WebSocketService } from "../services/web-socket.service";
import { MessageService } from "./message/message.service";
import { TabSelectionService } from "../services/tab-selection.service";
import { AutoRefreshService } from "../services/auto-refresh.service";
import { SearchService } from "../services/search.service";
import { ThemeService } from "../services/theme.service";
import { LoginService } from "../services/login.service";
import { MappingsComponent } from "./mappings/mappings.component";
import { StateComponent } from "./state/state.component";
import { HomeComponent } from "./home/home.component";

describe("Reset confirmation", () => {
  let wiremockService: jasmine.SpyObj<WiremockService>;
  let messageService: jasmine.SpyObj<MessageService>;
  let modalService: NgbModal;
  let confirmSpy: jasmine.Spy;

  beforeEach(() => {
    wiremockService = jasmine.createSpyObj<WiremockService>("WiremockService", [
      "resetAll",
      "resetMappings",
      "resetScenarios",
      "getProxyConfig",
    ]);
    wiremockService.resetAll.and.returnValue(of({} as any));
    wiremockService.resetMappings.and.returnValue(of({} as any));
    wiremockService.resetScenarios.and.returnValue(of({} as any));
    wiremockService.getProxyConfig.and.returnValue(EMPTY);
    messageService = jasmine.createSpyObj<MessageService>("MessageService", ["setMessage"]);
    modalService = {} as NgbModal;
    confirmSpy = spyOn(ConfirmDialogComponent, "open");
  });

  const cases: {
    name: string;
    run: () => void;
    reset: () => jasmine.Spy;
  }[] = [
    {
      name: "Mappings: reset mappings",
      run: () => mappings().resetMappings(),
      reset: () => wiremockService.resetMappings,
    },
    {
      name: "Mappings: reset all scenarios",
      run: () => mappings().resetAllScenarios(),
      reset: () => wiremockService.resetScenarios,
    },
    {
      name: "State: reset all scenarios",
      run: () => state().resetAllScenarios(),
      reset: () => wiremockService.resetScenarios,
    },
    {
      name: "Home: reset all",
      run: () => home().resetAll(),
      reset: () => wiremockService.resetAll,
    },
  ];

  function mappings() {
    return new MappingsComponent(
      wiremockService,
      {} as WebSocketService,
      messageService,
      {} as TabSelectionService,
      {} as AutoRefreshService,
      modalService
    );
  }

  function state() {
    return new StateComponent(
      wiremockService,
      {} as WebSocketService,
      messageService,
      {} as AutoRefreshService,
      modalService
    );
  }

  function home() {
    return new HomeComponent(
      wiremockService,
      messageService,
      {} as WebSocketService,
      {} as SearchService,
      {} as AutoRefreshService,
      modalService,
      {} as Router,
      {} as ThemeService,
      {} as LoginService
    );
  }

  cases.forEach(c => {
    describe(c.name, () => {
      it("asks before resetting", () => {
        confirmSpy.and.returnValue(EMPTY);

        c.run();

        expect(confirmSpy).toHaveBeenCalledTimes(1);
        const [usedModalService, options] = confirmSpy.calls.mostRecent().args;
        expect(usedModalService).toBe(modalService);
        expect(options.confirmLabel).toMatch(/^Reset/);
      });

      it("does not reset when cancelled", () => {
        confirmSpy.and.returnValue(EMPTY);

        c.run();

        expect(c.reset()).not.toHaveBeenCalled();
        expect(messageService.setMessage).not.toHaveBeenCalled();
      });

      it("resets once confirmed", () => {
        confirmSpy.and.returnValue(of(undefined));

        c.run();

        expect(c.reset()).toHaveBeenCalledTimes(1);
      });
    });
  });
});
