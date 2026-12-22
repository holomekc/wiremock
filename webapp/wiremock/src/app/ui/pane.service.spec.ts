import { TestBed } from "@angular/core/testing";
import { PaneService } from "./pane.service";

describe("PaneService", () => {
  const create = (): PaneService => {
    TestBed.resetTestingModule();
    return TestBed.inject(PaneService);
  };

  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it("starts with the default width and a visible list", () => {
    const pane = create();

    expect(pane.width()).toBe(PaneService.DEFAULT_WIDTH);
    expect(pane.listHidden()).toBeFalse();
    expect(pane.detailOpen()).toBeFalse();
  });

  it("keeps the width inside its limits", () => {
    const pane = create();

    pane.resize(10);
    expect(pane.width()).toBe(PaneService.MIN_WIDTH);
    pane.resize(5000);
    expect(pane.width()).toBe(PaneService.MAX_WIDTH);
  });

  it("remembers the width and the hidden list", () => {
    const pane = create();
    pane.resize(400);
    pane.saveWidth();
    pane.toggleList();

    const next = create();

    expect(next.width()).toBe(400);
    expect(next.listHidden()).toBeTrue();
  });

  it("ignores a broken stored width", () => {
    localStorage.setItem("wm.list.width", '"wide"');

    expect(create().width()).toBe(PaneService.DEFAULT_WIDTH);
  });

  it("opens and closes the detail", () => {
    const pane = create();
    pane.openDetail();
    expect(pane.detailOpen()).toBeTrue();
    pane.closeDetail();
    expect(pane.detailOpen()).toBeFalse();
  });
});
