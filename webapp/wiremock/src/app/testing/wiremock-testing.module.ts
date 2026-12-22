import { NgModule } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule, ReactiveFormsModule } from "@angular/forms";
import { provideHttpClient, withXhr } from "@angular/common/http";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { provideRouter, RouterModule } from "@angular/router";
import { NgbActiveModal, NgbModule } from "@ng-bootstrap/ng-bootstrap";
import { FaIconLibrary, FontAwesomeModule } from "@fortawesome/angular-fontawesome";
import { fas } from "@fortawesome/free-solid-svg-icons";
import { HighlightModule, provideHighlightOptions } from "ngx-highlightjs";
import { NEVER } from "rxjs";
import { AppComponent } from "../app.component";
import { HomeComponent } from "../components/home/home.component";
import { MappingFormComponent } from "../components/mappings/mapping-form.component";
import { MappingsComponent } from "../components/mappings/mappings.component";
import { ListViewComponent } from "../components/list-view/list-view.component";
import { RequestsComponent } from "../components/requests/requests.component";
import { RequestDetailComponent } from "../components/requests/request-detail.component";
import { RequestBodyComponent } from "../components/requests/request-body.component";
import { LayoutComponent } from "../components/layout/layout.component";
import { CodeEntryComponent } from "../components/code-entry/code-entry.component";
import { RawSeparatedComponent } from "../components/raw-separated/raw-separated.component";
import { RawDirective } from "../components/raw-separated/raw.directive";
import { SeparatedDirective } from "../components/raw-separated/separated.directive";
import { TestDirective } from "../components/raw-separated/test.directive";
import { SeparatedComponent } from "../components/separated/separated.component";
import { KeysPipe } from "../pipes/keys.pipe";
import { CapitalizeFirstPipe } from "../pipes/capitalize-first.pipe";
import { IsObjectPipe } from "../pipes/is-object.pipe";
import { IsNoObjectPipe } from "../pipes/is-no-object.pipe";
import { PrettifyPipe } from "../pipes/prettify.pipe";
import { SplitCamelCasePipe } from "../pipes/split-camel-case.pipe";
import { MessageComponent } from "../components/message/message.component";
import { DialogRecordingComponent } from "../dialogs/dialog-recording/dialog-recording.component";
import { CodeEditorComponent } from "../components/code-editor/code-editor.component";
import { StateComponent } from "../components/state/state.component";
import { StateMachineComponent } from "../components/state-machine/state-machine.component";
import { CurlPreviewComponent } from "../components/curl-preview/curl-preview.component";
import { MappingTestComponent } from "../components/mapping-test/mapping-test.component";
import { TreeViewComponent } from "../components/tree-view/tree-view.component";
import { FileNameComponent } from "../dialogs/file-name/file-name.component";
import { MappingCommentComponent } from "../components/mapping-comment/mapping-comment.component";
import { ImportMappingsComponent } from "../dialogs/import-mappings/import-mappings.component";
import { ConfirmDialogComponent } from "../dialogs/confirm-dialog/confirm-dialog.component";
import { FilesComponent } from "../components/files/files.component";
import { NearMissesComponent } from "../components/near-misses/near-misses.component";
import { JournalFilterComponent } from "../components/journal-filter/journal-filter.component";
import { WebSocketService } from "../services/web-socket.service";
import { WiremockService } from "../services/wiremock.service";
import { UI } from "../ui";
import { WriteActionDirective } from "../directives/write-action.directive";
import * as hljs from "highlight.js/lib/core";
import * as hljsJson from "highlight.js/lib/languages/json";
import * as hljsXml from "highlight.js/lib/languages/xml";
import * as hljsHttp from "highlight.js/lib/languages/http";

// Same declarations as AppModule, so a component under test finds its child components,
// directives and pipes. Keep in sync with app.module.ts.
const DECLARATIONS = [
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
];

const MODULES = [
  CommonModule,
  FormsModule,
  ReactiveFormsModule,
  RouterModule,
  NgbModule,
  FontAwesomeModule,
  HighlightModule,
  WriteActionDirective,
  ...UI,
];

/**
 * Test-only replacement for AppModule: the app's components, directives and pipes with the
 * modules they use, but with test doubles for the outside world (HttpClientTestingBackend
 * instead of the WireMock admin API, an empty router, a silent web socket).
 */
@NgModule({
  declarations: DECLARATIONS,
  imports: MODULES,
  exports: [...DECLARATIONS, ...MODULES],
  providers: [
    provideHttpClient(withXhr()),
    provideHttpClientTesting(),
    provideRouter([]),
    provideHighlightOptions({
      coreLibraryLoader: () => Promise.resolve(hljs),
      languages: {
        json: () => Promise.resolve(hljsJson),
        xml: () => Promise.resolve(hljsXml),
        http: () => Promise.resolve(hljsHttp),
      },
    }),
    WiremockService,
    NgbActiveModal,
    { provide: WebSocketService, useValue: { observe: () => NEVER, observeMessages: () => NEVER } },
  ],
})
export class WiremockTestingModule {
  constructor(library: FaIconLibrary) {
    library.addIconPacks(fas);
  }
}
