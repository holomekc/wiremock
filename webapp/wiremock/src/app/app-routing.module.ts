import { inject, NgModule } from "@angular/core";
import { RedirectFunction, Router, RouterModule, Routes } from "@angular/router";
import { MappingsComponent } from "./components/mappings/mappings.component";
import { RequestsComponent, RequestsShow } from "./components/requests/requests.component";
import { StateComponent } from "./components/state/state.component";
import { FilesComponent } from "./components/files/files.component";
import { LoginComponent } from "./components/login/login.component";
import { HomeComponent } from "./components/home/home.component";
import { SetupComponent } from "./components/setup/setup.component";
import { ChangePasswordComponent } from "./components/change-password/change-password.component";
import { UsersComponent } from "./components/users/users.component";
import { unsavedChangesGuard } from "./guards/unsaved-changes.guard";
import { adminGuard, authGuard, sessionGuard } from "./guards/auth.guard";

const toRequests =
  (show: RequestsShow): RedirectFunction =>
  ({ queryParams }) =>
    inject(Router).createUrlTree(["/requests"], { queryParams: { ...queryParams, show } });

export const routes: Routes = [
  {
    path: "",
    component: HomeComponent,
    canActivate: [authGuard],
    children: [
      {
        path: "",
        redirectTo: "mappings",
        pathMatch: "full",
      },
      {
        path: "mappings",
        component: MappingsComponent,
        canDeactivate: [unsavedChangesGuard],
      },
      {
        path: "requests",
        component: RequestsComponent,
      },
      // links from before matched and unmatched requests shared a page
      {
        path: "matched",
        redirectTo: toRequests("matched"),
      },
      {
        path: "unmatched",
        redirectTo: toRequests("unmatched"),
      },
      {
        path: "state",
        component: StateComponent,
      },
      {
        path: "files",
        component: FilesComponent,
        canDeactivate: [(files: FilesComponent) => files.canLeave()],
      },
      // no dot in route paths: the server only rewrites /__admin/webapp/<x> without dot to index.html
      {
        path: "password",
        component: ChangePasswordComponent,
        canActivate: [sessionGuard],
      },
      {
        path: "users",
        component: UsersComponent,
        canActivate: [adminGuard],
      },
    ],
  },
  {
    path: "login",
    component: LoginComponent,
  },
  {
    path: "setup",
    component: SetupComponent,
  },
];

@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule],
})
export class AppRoutingModule {}
