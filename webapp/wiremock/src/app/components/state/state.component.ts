import { Component, OnDestroy, OnInit, ChangeDetectionStrategy } from "@angular/core";

import { catchError, debounceTime, filter, switchMap, takeUntil } from "rxjs/operators";
import { EMPTY, merge, Observable, Subject } from "rxjs";
import { WiremockService } from "../../services/wiremock.service";
import { WebSocketService } from "../../services/web-socket.service";
import { Message, MessageService, MessageType } from "../message/message.service";
import { AutoRefreshService } from "../../services/auto-refresh.service";
import { UtilService } from "../../services/util.service";
import { Scenario, Transition } from "../../model/wiremock/scenario";
import { ScenarioResult } from "../../model/wiremock/scenario-result";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { ConfirmDialogComponent } from "../../dialogs/confirm-dialog/confirm-dialog.component";

type View = "List" | "Diagram";

const VIEW_KEY = "wm.scenario.view";

interface StateGroup {
  /** Undefined: the mappings match in every state. */
  state?: string;
  transitions: Transition[];
}

@Component({
  selector: "wm-state",
  templateUrl: "./state.component.html",
  styleUrls: ["./state.component.scss"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class StateComponent implements OnInit, OnDestroy {
  readonly views: readonly View[] = ["List", "Diagram"];
  view: View = localStorage.getItem(VIEW_KEY) === "Diagram" ? "Diagram" : "List";

  result?: Scenario[];

  private groups = new WeakMap<Scenario, StateGroup[]>();
  private readonly reload$ = new Subject<void>();
  private readonly ngUnsubscribe = new Subject<void>();

  constructor(
    private wiremockService: WiremockService,
    private webSocketService: WebSocketService,
    private messageService: MessageService,
    private autoRefreshService: AutoRefreshService,
    private modalService: NgbModal
  ) {}

  ngOnInit() {
    this.reload$
      .pipe(
        switchMap(() => this.wiremockService.getScenarios().pipe(catchError(err => this.showError(err)))),
        takeUntil(this.ngUnsubscribe)
      )
      .subscribe(data => (this.result = new ScenarioResult().deserialize(data).scenarios));

    merge(this.webSocketService.observe("mappings"), this.webSocketService.observe("scenario"))
      .pipe(
        filter(() => this.autoRefreshService.isAutoRefreshEnabled()),
        debounceTime(100),
        takeUntil(this.ngUnsubscribe)
      )
      .subscribe(() => this.reload$.next());

    this.reload$.next();
  }

  ngOnDestroy(): void {
    this.ngUnsubscribe.next();
    this.ngUnsubscribe.complete();
  }

  setView(view: View) {
    this.view = view;
    localStorage.setItem(VIEW_KEY, view);
  }

  groupsOf(scenario: Scenario): StateGroup[] {
    let groups = this.groups.get(scenario);
    if (!groups) {
      const transitions = scenario.transitions;
      const leaving = (state?: string): StateGroup => ({
        state,
        transitions: transitions.filter(transition => transition.from === state),
      });
      const any = leaving();
      groups = [...scenario.states.map(leaving), ...(any.transitions.length > 0 ? [any] : [])];
      this.groups.set(scenario, groups);
    }
    return groups;
  }

  resetAllScenarios() {
    this.change(
      ConfirmDialogComponent.open(this.modalService, {
        title: "Reset scenarios",
        message: "Reset all scenarios to their initial state?",
        confirmLabel: "Reset scenarios",
      }).pipe(switchMap(() => this.wiremockService.resetScenarios())),
      "Reset of all scenarios successful"
    );
  }

  resetScenario(scenario: Scenario) {
    this.change(this.wiremockService.resetScenario(scenario.name), "Scenario reset");
  }

  setScenarioState(scenario: Scenario, state: string) {
    if (state !== scenario.state) {
      this.change(this.wiremockService.setScenario(scenario.name, state), "Scenario state set");
    }
  }

  private change(request: Observable<unknown>, done: string) {
    request.subscribe({
      next: () => {
        this.messageService.setMessage(new Message(done, MessageType.INFO));
        this.reload$.next();
      },
      error: err => this.showError(err),
    });
  }

  private showError(err: unknown): Observable<never> {
    UtilService.showErrorMessage(this.messageService, err);
    return EMPTY;
  }
}
