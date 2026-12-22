import { Component, OnDestroy, OnInit, ChangeDetectionStrategy } from "@angular/core";
import { Router } from "@angular/router";
import { WiremockService } from "../../services/wiremock.service";
import { UtilService } from "../../services/util.service";
import { Message, MessageService, MessageType } from "../message/message.service";
import { RecordSpec } from "../../model/wiremock/record-spec";
import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { ConfirmDialogComponent } from "../../dialogs/confirm-dialog/confirm-dialog.component";
import { DialogRecordingComponent } from "../../dialogs/dialog-recording/dialog-recording.component";
import { SearchService } from "../../services/search.service";
import { RecordingStatus } from "../../model/wiremock/recording-status";
import { Subject } from "rxjs/internal/Subject";
import { WebSocketService } from "../../services/web-socket.service";
import { auditTime, catchError, debounceTime, filter, switchMap, takeUntil } from "rxjs/operators";
import { EMPTY, merge } from "rxjs";
import { AutoRefreshService } from "../../services/auto-refresh.service";
import { Theme, ThemeService } from "../../services/theme.service";
import { AuthState, LoginService } from "../../services/login.service";
import { SegOption } from "../../ui/seg.component";

const NAV_COLLAPSED_KEY = "wm.nav.collapsed";

@Component({
  selector: "wm-home",
  templateUrl: "./home.component.html",
  styleUrls: ["./home.component.scss"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class HomeComponent implements OnInit, OnDestroy {
  private ngUnsubscribe: Subject<boolean> = new Subject();

  navCollapsed = localStorage.getItem(NAV_COLLAPSED_KEY) !== "false";

  /** Requests in the journal that matched no mapping. */
  unmatchedCount = 0;

  currentRecordingStatus?: RecordingStatus;
  version?: string;
  guiVersion?: string;

  RecordingStatus = RecordingStatus;

  autoRefreshEnabled = true;

  theme: Theme = "auto";
  readonly themes: SegOption<Theme>[] = [
    { value: "auto", label: "Auto" },
    { value: "light", label: "Light" },
    { value: "dark", label: "Dark" },
  ];

  canLogout = false;

  authState?: AuthState;

  constructor(
    private wiremockService: WiremockService,
    private messageService: MessageService,
    private webSocketService: WebSocketService,
    private searchService: SearchService,
    private autoRefreshService: AutoRefreshService,
    private modalService: NgbModal,
    private router: Router,
    private themeService: ThemeService,
    private loginService: LoginService
  ) {}

  ngOnInit() {
    this.autoRefreshService.autoRefresh$.pipe(takeUntil(this.ngUnsubscribe)).subscribe(enabled => {
      this.autoRefreshEnabled = enabled;
    });

    this.webSocketService
      .observe("recording")
      .pipe(debounceTime(100), takeUntil(this.ngUnsubscribe))
      .subscribe(() => {
        this.loadRecordingStatus();
      });

    this.theme = this.themeService.getPreferredTheme();

    this.loginService.state$.pipe(takeUntil(this.ngUnsubscribe)).subscribe(state => {
      this.authState = state;
    });

    this.loginService.login$.pipe(takeUntil(this.ngUnsubscribe)).subscribe(loggedIn => {
      this.canLogout = this.loginService.canLogout();
      if (loggedIn) {
        this.loadOnInit();
      }
    });

    this.loadOnInit();
    this.watchUnmatched();
  }

  private watchUnmatched() {
    merge(
      this.autoRefreshService.autoRefresh$,
      this.loginService.login$,
      // under load every request sends an event
      this.webSocketService.observe("unmatched").pipe(auditTime(1000))
    )
      .pipe(
        filter(() => this.autoRefreshEnabled),
        // only a hint, so an error needs no message
        switchMap(() => this.wiremockService.getUnmatchedCount().pipe(catchError(() => EMPTY))),
        takeUntil(this.ngUnsubscribe)
      )
      .subscribe(count => {
        this.unmatchedCount = count;
      });
  }

  private loadOnInit() {
    this.loadRecordingStatus();
    this.loadVersion();
  }

  private loadRecordingStatus() {
    this.wiremockService.getRecordingStatus().subscribe({
      next: data => {
        this.currentRecordingStatus = data;
      },
      error: err => {
        UtilService.showErrorMessage(this.messageService, err);
      },
    });
  }

  private loadVersion() {
    this.wiremockService.getVersion().subscribe({
      next: version => {
        this.version = version.version;
        this.guiVersion = version.guiVersion;
      },
    });
  }

  /** Matched and unmatched requests share one entry. */
  isRequestsActive(): boolean {
    return /^\/(requests|matched|unmatched)\b/.test(this.router.url);
  }

  toggleNavigation() {
    this.navCollapsed = !this.navCollapsed;
    localStorage.setItem(NAV_COLLAPSED_KEY, String(this.navCollapsed));
  }

  resetAll() {
    ConfirmDialogComponent.open(this.modalService, {
      title: "Reset all",
      message:
        "Reset mappings, scenarios and the request journal? Mappings that only exist in memory are removed and all recorded requests are cleared.",
      confirmLabel: "Reset all",
    })
      .pipe(switchMap(() => this.wiremockService.resetAll()))
      .subscribe({
        next: () => {
          this.messageService.setMessage(new Message("Reset all successful", MessageType.INFO));
        },
        error: err => {
          UtilService.showErrorMessage(this.messageService, err);
        },
      });
  }

  startRecording() {
    const dialog = this.modalService.open(DialogRecordingComponent);
    dialog.result.then(
      url => {
        this.actualStartRecording(url);
      },
      () => {
        // nothing to do
      }
    );
  }

  private actualStartRecording(url: string): void {
    const recordSpec: RecordSpec = new RecordSpec();
    recordSpec.targetBaseUrl = url;

    this.wiremockService.startRecording(recordSpec).subscribe({
      next: () => {
        this.messageService.setMessage(new Message("Recording started", MessageType.INFO));
      },
      error: err => {
        UtilService.showErrorMessage(this.messageService, err);
      },
    });
  }

  stopRecording() {
    this.wiremockService.stopRecording().subscribe({
      next: results => {
        if (UtilService.isDefined(results) && UtilService.isDefined(results.getIds()) && results.getIds().length > 0) {
          const result = results.getIds().join("|");

          this.router.navigate(["/mappings"]).then(
            () => {
              this.searchService.setValue(result);
              this.messageService.setMessage(new Message("Recording stopped", MessageType.INFO));
            },
            () => {
              // do nothing
            }
          );
        } else {
          this.messageService.setMessage(
            new Message("Recording stopped but no new mappings created", MessageType.INFO)
          );
        }
      },
      error: err => {
        UtilService.showErrorMessage(this.messageService, err);
      },
    });
  }

  snapshot() {
    this.wiremockService.snapshot().subscribe({
      next: results => {
        if (UtilService.isDefined(results) && UtilService.isDefined(results.mappings) && results.getIds().length > 0) {
          const result = results.getIds().join("|");

          this.router.navigate(["/mappings"]).then(
            () => {
              this.searchService.setValue(result);
              this.messageService.setMessage(new Message("Snapshot stopped", MessageType.INFO));
            },
            () => {
              // do nothing
            }
          );
        } else {
          this.messageService.setMessage(new Message("Snapshot taken but no new mappings created", MessageType.INFO));
        }
      },
      error: err => {
        UtilService.showErrorMessage(this.messageService, err);
      },
    });
  }

  setAutoRefresh(enabled: boolean) {
    this.autoRefreshService.setAutoRefresh(enabled);
  }

  shutdown() {
    this.wiremockService.shutdown().subscribe({
      next: () => {
        this.messageService.setMessage(new Message("Shutdown successful", MessageType.INFO));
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

  changeTheme(theme: Theme) {
    this.themeService.setTheme(theme);
    this.theme = this.themeService.getPreferredTheme();
  }

  logout() {
    this.loginService.logout();
  }
}
