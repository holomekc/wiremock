import { BrowserModule } from "@angular/platform-browser";
import { inject, NgModule, provideAppInitializer } from "@angular/core";
import { firstValueFrom } from "rxjs";

import { AppRoutingModule } from "./app-routing.module";
import { AppComponent } from "./app.component";
import { HomeComponent } from "./components/home/home.component";
import { MappingFormComponent } from "./components/mappings/mapping-form.component";
import { MappingsComponent } from "./components/mappings/mappings.component";
import {
  NgbAlertModule,
  NgbDropdownModule,
  NgbModal,
  NgbModalModule,
  NgbNavModule,
  NgbPaginationModule,
  NgbPopoverModule,
  NgbToastModule,
  NgbTooltipModule,
} from "@ng-bootstrap/ng-bootstrap";
import { FaIconLibrary, FontAwesomeModule } from "@fortawesome/angular-fontawesome";
import {
  faAlignJustify,
  faAngleDoubleUp,
  faAnglesLeft,
  faAnglesRight,
  faArrowDown,
  faArrowLeft,
  faArrowRight,
  faArrowUp,
  faCamera,
  faCheck,
  faChevronDown,
  faChevronRight,
  faCircleXmark,
  faClock,
  faCode,
  faCog,
  faComment,
  faCookie,
  faCopy,
  faDoorOpen,
  faDotCircle,
  faDownload,
  faEllipsis,
  faExchangeAlt,
  faFileAlt,
  faFingerprint,
  faFolder,
  faHashtag,
  faKey,
  faMobileScreen,
  faLink,
  faList,
  faMapSigns,
  faPaperPlane,
  faPaperclip,
  faPause,
  faPencilAlt,
  faPlay,
  faPlus,
  faPowerOff,
  faQuestion,
  faSave,
  faScissors,
  faSearch,
  faSitemap,
  faStop,
  faSyncAlt,
  faTableColumns,
  faTimes,
  faTowerBroadcast,
  faTrash,
  faUpload,
  faUser,
  faUsers,
  faWandMagicSparkles,
} from "@fortawesome/free-solid-svg-icons";
import { ListViewComponent } from "./components/list-view/list-view.component";
import { RequestsComponent } from "./components/requests/requests.component";
import { RequestDetailComponent } from "./components/requests/request-detail.component";
import { RequestBodyComponent } from "./components/requests/request-body.component";
import { LayoutComponent } from "./components/layout/layout.component";
import { HTTP_INTERCEPTORS, provideHttpClient, withInterceptorsFromDi, withXhr } from "@angular/common/http";
import { WiremockService } from "./services/wiremock.service";
import { CodeEntryComponent } from "./components/code-entry/code-entry.component";
import { FormsModule, ReactiveFormsModule } from "@angular/forms";
import { RawSeparatedComponent } from "./components/raw-separated/raw-separated.component";
import { RawDirective } from "./components/raw-separated/raw.directive";
import { SeparatedComponent } from "./components/separated/separated.component";
import { SeparatedDirective } from "./components/raw-separated/separated.directive";
import { KeysPipe } from "./pipes/keys.pipe";
import { CapitalizeFirstPipe } from "./pipes/capitalize-first.pipe";
import { IsObjectPipe } from "./pipes/is-object.pipe";
import { IsNoObjectPipe } from "./pipes/is-no-object.pipe";
import { PrettifyPipe } from "./pipes/prettify.pipe";
import { SplitCamelCasePipe } from "./pipes/split-camel-case.pipe";
import { WebSocketService } from "./services/web-socket.service";
import { MessageComponent } from "./components/message/message.component";
import { MessageService } from "./components/message/message.service";
import { DialogRecordingComponent } from "./dialogs/dialog-recording/dialog-recording.component";
import { SearchService } from "./services/search.service";
import { CodeEditorComponent } from "./components/code-editor/code-editor.component";
import { StateComponent } from "./components/state/state.component";
import { StateMachineComponent } from "./components/state-machine/state-machine.component";
import { CurlPreviewComponent } from "./components/curl-preview/curl-preview.component";
import { MappingTestComponent } from "./components/mapping-test/mapping-test.component";
import { TestDirective } from "./components/raw-separated/test.directive";
import { TreeViewComponent } from "./components/tree-view/tree-view.component";
import { HIGHLIGHT_OPTIONS, HighlightModule } from "ngx-highlightjs";
import { FilesComponent } from "./components/files/files.component";
import { NearMissesComponent } from "./components/near-misses/near-misses.component";
import { JournalFilterComponent } from "./components/journal-filter/journal-filter.component";
import { FileNameComponent } from "./dialogs/file-name/file-name.component";
import { MappingCommentComponent } from "./components/mapping-comment/mapping-comment.component";
import { ImportMappingsComponent } from "./dialogs/import-mappings/import-mappings.component";
import { ConfirmDialogComponent } from "./dialogs/confirm-dialog/confirm-dialog.component";
import { AuthInterceptor } from "./interceptors/auth-interceptor";
import { LoginService } from "./services/login.service";
import { UI } from "./ui";
import { WriteActionDirective } from "./directives/write-action.directive";

@NgModule({
  declarations: [
    AppComponent,
    HomeComponent,
    MappingsComponent,
    MappingFormComponent,
    ListViewComponent,
    RequestsComponent,
    RequestDetailComponent,
    RequestBodyComponent,
    LayoutComponent,
    CodeEntryComponent,
    RawSeparatedComponent,
    RawDirective,
    SeparatedDirective,
    TestDirective,
    SeparatedComponent,
    KeysPipe,
    CapitalizeFirstPipe,
    IsObjectPipe,
    IsNoObjectPipe,
    PrettifyPipe,
    SplitCamelCasePipe,
    MessageComponent,
    DialogRecordingComponent,
    CodeEditorComponent,
    StateComponent,
    StateMachineComponent,
    CurlPreviewComponent,
    MappingTestComponent,
    TreeViewComponent,
    FileNameComponent,
    ConfirmDialogComponent,
    MappingCommentComponent,
    ImportMappingsComponent,
    FilesComponent,
    NearMissesComponent,
    JournalFilterComponent,
  ],
  imports: [
    BrowserModule,
    AppRoutingModule,
    FontAwesomeModule,
    ReactiveFormsModule,
    FormsModule,
    // ng-bootstrap
    NgbNavModule,
    NgbModalModule,
    NgbDropdownModule,
    NgbAlertModule,
    NgbTooltipModule,
    NgbPopoverModule,
    NgbPaginationModule,
    NgbToastModule,
    HighlightModule,
    WriteActionDirective,
    ...UI,
  ],
  providers: [
    WiremockService,
    WebSocketService,
    MessageService,
    SearchService,
    NgbModal,
    {
      provide: HIGHLIGHT_OPTIONS,
      useValue: {
        coreLibraryLoader: () => import("highlight.js/lib/core"),
        // lineNumbersLoader: () => import('ngx-highlightjs/line-numbers'),
        languages: {
          //  'html', 'json', 'xml', 'http'
          json: () => import("highlight.js/lib/languages/json"),
          xml: () => import("highlight.js/lib/languages/xml"),
          http: () => import("highlight.js/lib/languages/http"),
        },
        themePath: "assets/highlightjs/styles/github.css",
      },
    },
    provideHttpClient(withXhr(), withInterceptorsFromDi()),
    {
      provide: HTTP_INTERCEPTORS,
      useClass: AuthInterceptor,
      multi: true,
    },
    // detect the auth mode (session / basic / none) before the first navigation
    provideAppInitializer(() => firstValueFrom(inject(LoginService).init())),
  ],
  bootstrap: [AppComponent],
})
export class AppModule {
  constructor(library: FaIconLibrary) {
    // add icons. Only remove if not used anymore otherwise app will crash!
    library.addIcons(faAnglesLeft);
    library.addIcons(faAnglesRight);
    library.addIcons(faArrowLeft);
    library.addIcons(faArrowRight);
    library.addIcons(faCircleXmark);
    library.addIcons(faEllipsis);
    library.addIcons(faMapSigns);
    library.addIcons(faPause);
    library.addIcons(faSitemap);
    library.addIcons(faTableColumns);
    library.addIcons(faSearch);
    library.addIcons(faPlus);
    library.addIcons(faPencilAlt);
    library.addIcons(faTrash);
    library.addIcons(faSave);
    library.addIcons(faTimes);
    library.addIcons(faSyncAlt);
    library.addIcons(faClock);
    library.addIcons(faAngleDoubleUp);
    library.addIcons(faAlignJustify);
    library.addIcons(faFileAlt);
    library.addIcons(faLink);
    library.addIcons(faExchangeAlt);
    library.addIcons(faCopy);
    library.addIcons(faCog);
    library.addIcons(faComment);
    library.addIcons(faPowerOff);
    library.addIcons(faDotCircle);
    library.addIcons(faPlay);
    library.addIcons(faStop);
    library.addIcons(faCamera);
    library.addIcons(faFolder);
    library.addIcons(faCheck);
    library.addIcons(faChevronRight);
    library.addIcons(faChevronDown);
    library.addIcons(faList);
    library.addIcons(faPaperclip);
    library.addIcons(faUpload);
    library.addIcons(faDownload);
    library.addIcons(faArrowUp);
    library.addIcons(faArrowDown);
    library.addIcons(faDoorOpen);
    library.addIcons(faKey);
    library.addIcons(faFingerprint);
    library.addIcons(faMobileScreen);
    library.addIcons(faUser);
    library.addIcons(faUsers);
    library.addIcons(faArrowRight);
    library.addIcons(faCode);
    library.addIcons(faCookie);
    library.addIcons(faHashtag);
    library.addIcons(faPaperPlane);
    library.addIcons(faQuestion);
    library.addIcons(faScissors);
    library.addIcons(faTowerBroadcast);
    library.addIcons(faWandMagicSparkles);
  }
}
