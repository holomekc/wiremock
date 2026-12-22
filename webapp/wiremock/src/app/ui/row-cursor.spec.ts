import { RowCursor } from "./row-cursor";

describe("RowCursor", () => {
  const keys = ["a", "b", "c"];

  it("starts at the active row, otherwise at the first", () => {
    const cursor = new RowCursor();
    cursor.sync(keys, "b");
    expect(cursor.key).toBe("b");

    const other = new RowCursor();
    other.sync(keys);
    expect(other.key).toBe("a");
  });

  it("stays on its row while the row exists", () => {
    const cursor = new RowCursor();
    cursor.key = "c";
    cursor.sync(keys, "a");
    expect(cursor.key).toBe("c");

    cursor.sync(["a", "b"], "b");
    expect(cursor.key).toBe("b");
  });

  it("moves with the arrow keys, Home and End and stops at the ends", () => {
    const cursor = new RowCursor();
    cursor.sync(keys);

    expect(cursor.move(keys, "ArrowDown")).toBe(1);
    expect(cursor.move(keys, "End")).toBe(2);
    expect(cursor.move(keys, "ArrowDown")).toBe(2);
    expect(cursor.move(keys, "Home")).toBe(0);
    expect(cursor.move(keys, "ArrowUp")).toBe(0);
    expect(cursor.move(keys, "x")).toBeUndefined();
    expect(cursor.key).toBe("a");
  });

  it("has nothing to move in an empty list", () => {
    const cursor = new RowCursor();
    cursor.sync([]);

    expect(cursor.key).toBeUndefined();
    expect(cursor.move([], "ArrowDown")).toBeUndefined();
  });
});
