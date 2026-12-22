import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideHttpClient, withXhr } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { provideRouter, Router } from "@angular/router";
import { FaIconLibrary } from "@fortawesome/angular-fontawesome";
import { fas } from "@fortawesome/free-solid-svg-icons";
import { EMPTY, of } from "rxjs";

import { UsersComponent } from "./users.component";
import { LoginService } from "../../services/login.service";
import { MessageService } from "../message/message.service";
import { ConfirmDialogComponent } from "../../dialogs/confirm-dialog/confirm-dialog.component";
import { UtilService } from "../../services/util.service";
import { environment } from "../../../environments/environment";

const AUTH = environment.url + "auth/";
const TOKEN = { id: "t1", name: "ci", role: "READ_ONLY", createdBy: "alice", createdAt: "2026-12-21T10:00:00Z" };

describe("UsersComponent", () => {
  let fixture: ComponentFixture<UsersComponent>;
  let component: UsersComponent;
  let http: HttpTestingController;
  let messageService: jasmine.SpyObj<MessageService>;

  beforeEach(async () => {
    messageService = jasmine.createSpyObj<MessageService>("MessageService", ["setMessage"]);
    await TestBed.configureTestingModule({
      imports: [UsersComponent],
      providers: [
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: MessageService, useValue: messageService },
      ],
    }).compileComponents();
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    TestBed.inject(LoginService).state$.next({
      mode: "session",
      authenticated: true,
      setupRequired: false,
      user: "alice",
      role: "ADMIN",
      csrfToken: "csrf",
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(UsersComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    http
      .expectOne(r => r.method === "GET" && r.url === AUTH + "users")
      .flush({
        users: [
          { username: "alice", role: "ADMIN", totpEnabled: false, passkeys: 0 },
          { username: "bob", role: "READ_ONLY", totpEnabled: true, passkeys: 2 },
        ],
      });
    http
      .expectOne(r => r.method === "GET" && r.url === AUTH + "tokens")
      .flush({
        tokens: [TOKEN, { ...TOKEN, id: "t2", name: "used", lastUsedAt: "2026-12-22T09:30:00Z" }],
      });
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  const element = (): HTMLElement => {
    return fixture.nativeElement as HTMLElement;
  };

  it("lists users and tokens", () => {
    expect(element().querySelectorAll(".wm-user-row").length).toBe(2);
    expect(element().querySelectorAll(".wm-token-row").length).toBe(2);
  });

  it("shows when a token was used last", () => {
    const used = element().querySelectorAll(".wm-token-row .wm-token-used");
    expect(used[0].textContent?.trim()).toBe("Never used");
    expect(used[1].textContent?.trim()).toMatch(/^Last used 22 Dec 2026, \d\d:30$/);
  });

  it("does not offer to delete the own user", () => {
    const deleteButtons = element().querySelectorAll<HTMLButtonElement>(".wm-delete-user");
    expect(deleteButtons[0].disabled).toBeTrue();
    expect(deleteButtons[1].disabled).toBeFalse();
  });

  it("creates a user and reloads the list", () => {
    component.newUser = { username: "carol", password: "a-long-password", role: "ADMIN" };

    component.createUser();
    const req = http.expectOne(r => r.method === "POST" && r.url === AUTH + "users");
    expect(req.request.body).toEqual({ username: "carol", password: "a-long-password", role: "ADMIN" });
    req.flush({ username: "carol", role: "ADMIN" }, { status: 201, statusText: "Created" });

    http.expectOne(r => r.method === "GET" && r.url === AUTH + "users").flush({ users: [] });
    expect(component.newUser.username).toBe("");
  });

  it("changes the role of a user", () => {
    component.changeRole(component.users[1], "ADMIN");

    const req = http.expectOne(r => r.method === "PUT" && r.url === AUTH + "users/bob");
    expect(req.request.body).toEqual({ role: "ADMIN" });
    req.flush({ username: "bob", role: "ADMIN" });
    http.expectOne(AUTH + "users").flush({ users: [] });
  });

  it("sets the password of a user", () => {
    component.startSetPassword(component.users[1]);
    component.password = "another-long-password";

    component.savePassword();

    const req = http.expectOne(r => r.method === "PUT" && r.url === AUTH + "users/bob");
    expect(req.request.body).toEqual({ password: "another-long-password" });
    req.flush({ username: "bob", role: "READ_ONLY" });
    expect(component.passwordFor).toBeUndefined();
  });

  it("deletes a user after confirmation", () => {
    spyOn(ConfirmDialogComponent, "open").and.returnValue(of(undefined));

    component.deleteUser(component.users[1]);

    http
      .expectOne(r => r.method === "DELETE" && r.url === AUTH + "users/bob")
      .flush(null, {
        status: 204,
        statusText: "No Content",
      });
    http.expectOne(AUTH + "users").flush({ users: [] });
  });

  it("shows the two-factor status and offers a reset only where it is on", () => {
    const rows = element().querySelectorAll(".wm-user-row");
    expect(rows[0].querySelector(".wm-totp-status")?.textContent).toContain("Off");
    expect(rows[1].querySelector(".wm-totp-status")?.textContent).toContain("On");
    expect(rows[0].querySelector(".wm-reset-totp")).toBeNull();
    expect(rows[1].querySelector(".wm-reset-totp")).not.toBeNull();
  });

  it("resets the two-factor login of a user after confirmation", () => {
    const open = spyOn(ConfirmDialogComponent, "open").and.returnValue(of(undefined));

    component.resetTotp(component.users[1]);

    expect(open.calls.mostRecent().args[1].message).toContain("bob");
    http
      .expectOne(r => r.method === "DELETE" && r.url === AUTH + "users/bob/totp")
      .flush(null, { status: 204, statusText: "No Content" });
    http.expectOne(AUTH + "users").flush({ users: [] });
    expect(messageService.setMessage).toHaveBeenCalled();
  });

  it("shows the number of passkeys and offers to remove them only where there are any", () => {
    const rows = element().querySelectorAll(".wm-user-row");
    expect(rows[0].textContent).not.toContain("Passkeys");
    expect(rows[0].querySelector(".wm-remove-passkeys")).toBeNull();
    expect(rows[1].querySelector(".wm-passkey-status")?.textContent?.trim()).toBe("Passkeys: 2");
    expect(rows[1].querySelector(".wm-remove-passkeys")?.textContent?.trim()).toBe("Remove passkeys");
  });

  it("removes the passkeys of a user after confirmation", () => {
    const open = spyOn(ConfirmDialogComponent, "open").and.returnValue(EMPTY);
    const remove = element().querySelector<HTMLButtonElement>(".wm-remove-passkeys");

    remove?.click();
    expect(open.calls.mostRecent().args[1].message).toContain("bob");
    http.expectNone(r => r.method === "DELETE");

    open.and.returnValue(of(undefined));
    remove?.click();
    http
      .expectOne(r => r.method === "DELETE" && r.url === AUTH + "users/bob/passkeys")
      .flush(null, { status: 204, statusText: "No Content" });
    http.expectOne(AUTH + "users").flush({ users: [] });
    expect(messageService.setMessage).toHaveBeenCalled();
  });

  it("shows a new token once and copies it", () => {
    const copy = spyOn(UtilService, "copyToClipboard").and.returnValue(true);
    component.newToken = { name: "deploy", role: "ADMIN" };

    component.createToken();
    http
      .expectOne(r => r.method === "POST" && r.url === AUTH + "tokens")
      .flush({ ...TOKEN, id: "t2", name: "deploy", token: "wmt_secret" }, { status: 201, statusText: "Created" });
    http.expectOne(AUTH + "tokens").flush({ tokens: [] });
    fixture.detectChanges();

    const shown = element().querySelector("#wmCreatedToken code");
    expect(shown?.textContent).toBe("wmt_secret");

    component.copyToken();
    expect(copy).toHaveBeenCalledWith("wmt_secret");

    component.dismissToken();
    fixture.detectChanges();
    expect(element().querySelector("#wmCreatedToken")).toBeNull();
  });

  it("revokes a token after confirmation", () => {
    spyOn(ConfirmDialogComponent, "open").and.returnValue(of(undefined));

    component.revokeToken(component.tokens[0]);

    http
      .expectOne(r => r.method === "DELETE" && r.url === AUTH + "tokens/t1")
      .flush(null, {
        status: 204,
        statusText: "No Content",
      });
    http.expectOne(AUTH + "tokens").flush({ tokens: [] });
  });

  it("shows the old role again when the server refuses the new one", async () => {
    await fixture.whenStable();
    const select = element().querySelector<HTMLSelectElement>(".wm-user-row select")!;
    expect(select.value).toBe("ADMIN");
    select.value = "READ_ONLY";
    select.dispatchEvent(new Event("change"));
    fixture.detectChanges();

    http.expectOne(r => r.method === "PUT").flush({}, { status: 409, statusText: "Conflict" });
    fixture.detectChanges();
    await fixture.whenStable();
    http.expectOne(AUTH + "users").flush({ users: [{ username: "alice", role: "ADMIN" }] });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(element().querySelector<HTMLSelectElement>(".wm-user-row select")?.value).toBe("ADMIN");
  });

  it("leaves the page after giving up the own admin role", () => {
    const navigate = spyOn(TestBed.inject(Router), "navigate").and.resolveTo(true);
    component.changeRole(component.users[0], "READ_ONLY");

    http.expectOne(r => r.method === "PUT").flush({ username: "alice", role: "READ_ONLY" });
    http.expectOne(AUTH + "me").flush({
      mode: "session",
      authenticated: true,
      setupRequired: false,
      user: "alice",
      role: "READ_ONLY",
      csrfToken: "csrf",
    });

    expect(navigate).toHaveBeenCalledWith(["mappings"]);
  });

  it("opens the form for a new user, shows an error in it and closes it with cancel", () => {
    expect(element().querySelector("#wmNewUser")).toBeNull();
    element().querySelector<HTMLButtonElement>("#wmAddUser")?.click();
    fixture.detectChanges();
    component.newUser = { username: "bob", password: "a-long-password", role: "READ_ONLY" };

    component.createUser();
    http.expectOne(r => r.method === "POST").flush({}, { status: 409, statusText: "Conflict" });
    fixture.detectChanges();

    expect(element().querySelector("#wmNewUser [role=alert]")?.textContent).toContain("already exists");
    component.closeNewUser();
    fixture.detectChanges();
    expect(element().querySelector("#wmNewUser")).toBeNull();
    expect(component.newUser.password).toBe("");
  });

  it("does not send a user name the server refuses", () => {
    component.newUser = { username: "bo b", password: "a-long-password", role: "READ_ONLY" };

    component.createUser();

    http.expectNone(r => r.method === "POST");
    expect(component.userError).toContain("Only letters");
  });

  it("shows server errors", () => {
    component.changeRole(component.users[0], "READ_ONLY");

    http
      .expectOne(r => r.method === "PUT")
      .flush({ errors: [{ code: 409, title: "Conflict" }] }, { status: 409, statusText: "Conflict" });
    http.expectOne(AUTH + "users").flush({ users: [] });

    expect(messageService.setMessage).toHaveBeenCalledWith(
      jasmine.objectContaining({ message: "The last admin cannot lose the admin role" })
    );
  });
});
