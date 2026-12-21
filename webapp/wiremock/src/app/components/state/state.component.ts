import { Component, ElementRef, OnDestroy, OnInit, ViewChild, ChangeDetectionStrategy } from "@angular/core";

import { debounceTime, filter, switchMap, takeUntil } from "rxjs/operators";
import { Subject } from "rxjs";
import { WiremockService } from "../../services/wiremock.service";
import { WebSocketService } from "../../services/web-socket.service";
import { Message, MessageService, MessageType } from "../message/message.service";
import { AutoRefreshService } from "../../services/auto-refresh.service";
import { UtilService } from "../../services/util.service";
import { Scenario } from "../../model/wiremock/scenario";
import { ScenarioResult } from "../../model/wiremock/scenario-result";
import { ProxyConfig } from "../../model/wiremock/proxy-config";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { ConfirmDialogComponent } from "../../dialogs/confirm-dialog/confirm-dialog.component";

@Component({
  selector: "wm-state",
  templateUrl: "./state.component.html",
  styleUrls: ["./state.component.scss"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class StateComponent implements OnInit, OnDestroy {
  @ViewChild("canvas")
  canvas!: ElementRef;

  @ViewChild("container")
  container!: ElementRef;

  result?: Scenario[];

  private ngUnsubscribe: Subject<boolean> = new Subject();

  constructor(
    private wiremockService: WiremockService,
    private webSocketService: WebSocketService,
    private messageService: MessageService,
    private autoRefreshService: AutoRefreshService,
    private modalService: NgbModal
  ) {}

  ngOnInit() {
    this.webSocketService
      .observe("mappings")
      .pipe(
        filter(() => this.autoRefreshService.isAutoRefreshEnabled()),
        takeUntil(this.ngUnsubscribe),
        debounceTime(100)
      )
      .subscribe(() => {
        this.loadScenarios();
      });

    this.webSocketService
      .observe("scenario")
      .pipe(
        filter(() => this.autoRefreshService.isAutoRefreshEnabled()),
        takeUntil(this.ngUnsubscribe),
        debounceTime(100)
      )
      .subscribe(() => {
        this.loadScenarios();
      });

    this.loadScenarios();
  }

  private loadScenarios() {
    this.wiremockService.getProxyConfig().subscribe({
      next: proxyData => {
        this.loadActualScenarios(new ProxyConfig().deserialize(proxyData));
      },
      error: () => {
        console.log("Could not load proxy config. Proxy feature deactivated");
        this.loadActualScenarios();
      },
    });
  }

  private loadActualScenarios(proxyConfig?: ProxyConfig) {
    this.wiremockService.getScenarios().subscribe({
      next: data => {
        const scenarioList = new ScenarioResult().deserialize(data, proxyConfig);
        this.result = scenarioList.scenarios;
      },
      error: err => {
        UtilService.showErrorMessage(this.messageService, err);
      },
    });
  }

  ngOnDestroy(): void {
    this.ngUnsubscribe.next(true);
    this.ngUnsubscribe.complete();
  }

  resetAllScenarios() {
    ConfirmDialogComponent.open(this.modalService, {
      title: "Reset scenarios",
      message: "Reset all scenarios to their initial state?",
      confirmLabel: "Reset scenarios",
    })
      .pipe(switchMap(() => this.wiremockService.resetScenarios()))
      .subscribe({
        next: () => {
          this.messageService.setMessage(new Message("Reset of all scenarios successful", MessageType.INFO));
          this.loadScenarios();
        },
        error: err => {
          UtilService.showErrorMessage(this.messageService, err);
        },
      });
  }

  setScenarioState(scenario: Scenario, state: string) {
    this.wiremockService.setScenario(scenario.id, state).subscribe({
      next: () => {
        this.messageService.setMessage(new Message("Scenario state set succesfully", MessageType.INFO));
        this.loadScenarios();
      },
      error: err => {
        UtilService.showErrorMessage(this.messageService, err);
      },
    });
  }
}
