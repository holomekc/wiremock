import { LoggedRequest } from "./logged-request";

describe("LoggedRequest", () => {
  const raw = { url: "/a", method: "GET", loggedDate: 0 } as any;

  it("keeps the journal id, so a selection survives reloading the journal", () => {
    const request = new LoggedRequest().deserialize({ ...raw, id: "1a2b" });

    expect(request.getId()).toBe("1a2b");
  });

  it("generates an id when the server sends none", () => {
    const first = new LoggedRequest().deserialize(raw);
    const second = new LoggedRequest().deserialize(raw);

    expect(first.getId()).toBeTruthy();
    expect(first.getId()).not.toBe(second.getId());
  });

  it("does not show the id in its code", () => {
    const request = new LoggedRequest().deserialize({ ...raw, id: "1a2b" });

    expect(request.getCode()).not.toContain("1a2b");
  });
});
