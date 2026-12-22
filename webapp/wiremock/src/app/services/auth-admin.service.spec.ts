import { TestBed } from "@angular/core/testing";
import { provideHttpClient, withXhr } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";

import { AuthAdminService } from "./auth-admin.service";
import { environment } from "../../environments/environment";

const AUTH = environment.url + "auth/";

describe("AuthAdminService", () => {
  let service: AuthAdminService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withXhr()), provideHttpClientTesting()],
    });
    service = TestBed.inject(AuthAdminService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it("lists users", () => {
    const next = jasmine.createSpy("next");
    service.getUsers().subscribe(next);

    http.expectOne(AUTH + "users").flush({ users: [{ username: "alice", role: "ADMIN" }] });

    expect(next).toHaveBeenCalledWith([{ username: "alice", role: "ADMIN" }]);
  });

  it("creates, updates and deletes users", () => {
    service.createUser("bob", "a-long-password", "READ_ONLY").subscribe();
    service.updateUser("bob", { role: "ADMIN" }).subscribe();
    service.deleteUser("bob@example.org").subscribe();

    const create = http.expectOne(r => r.method === "POST" && r.url === AUTH + "users");
    expect(create.request.body).toEqual({ username: "bob", password: "a-long-password", role: "READ_ONLY" });
    create.flush({ username: "bob", role: "READ_ONLY" }, { status: 201, statusText: "Created" });

    const update = http.expectOne(r => r.method === "PUT" && r.url === AUTH + "users/bob");
    expect(update.request.body).toEqual({ role: "ADMIN" });
    update.flush({ username: "bob", role: "ADMIN" });

    http
      .expectOne(r => r.method === "DELETE" && r.url === AUTH + "users/bob%40example.org")
      .flush(null, { status: 204, statusText: "No Content" });
  });

  it("resets the two-factor login of a user", () => {
    service.resetTotp("bob@example.org").subscribe();

    http
      .expectOne(r => r.method === "DELETE" && r.url === AUTH + "users/bob%40example.org/totp")
      .flush(null, { status: 204, statusText: "No Content" });
  });

  it("removes the passkeys of a user", () => {
    service.removePasskeys("bob@example.org").subscribe();

    http
      .expectOne(r => r.method === "DELETE" && r.url === AUTH + "users/bob%40example.org/passkeys")
      .flush(null, { status: 204, statusText: "No Content" });
  });

  it("lists, creates and revokes tokens", () => {
    const tokens = jasmine.createSpy("tokens");
    const created = jasmine.createSpy("created");
    service.getTokens().subscribe(tokens);
    service.createToken("ci", "READ_ONLY").subscribe(created);
    service.deleteToken("t1").subscribe();

    const token = { id: "t1", name: "ci", role: "READ_ONLY", createdBy: "alice", createdAt: "2026-12-21T10:00:00Z" };
    http.expectOne(r => r.method === "GET" && r.url === AUTH + "tokens").flush({ tokens: [token] });
    const create = http.expectOne(r => r.method === "POST" && r.url === AUTH + "tokens");
    expect(create.request.body).toEqual({ name: "ci", role: "READ_ONLY" });
    create.flush({ ...token, token: "wmt_secret" }, { status: 201, statusText: "Created" });
    http
      .expectOne(r => r.method === "DELETE" && r.url === AUTH + "tokens/t1")
      .flush(null, { status: 204, statusText: "No Content" });

    expect(tokens).toHaveBeenCalledWith([token]);
    expect(created).toHaveBeenCalledWith({ ...token, token: "wmt_secret" });
  });
});
