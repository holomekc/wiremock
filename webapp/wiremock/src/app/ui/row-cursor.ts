/** The one row of a list that is in the tab order. The arrow keys move it. */
export class RowCursor {
  key?: string;

  /** Keeps the cursor on an existing row: its own, otherwise the active one, otherwise the first. */
  sync(keys: string[], activeKey?: string) {
    if (this.key !== undefined && keys.includes(this.key)) {
      return;
    }
    this.key = activeKey !== undefined && keys.includes(activeKey) ? activeKey : keys[0];
  }

  /** Index of the row the key leads to. Undefined if the key does not move the cursor. */
  move(keys: string[], key: string): number | undefined {
    const current = keys.indexOf(this.key ?? "");
    const last = keys.length - 1;
    const targets: Record<string, number> = {
      ArrowDown: Math.min(current + 1, last),
      ArrowUp: Math.max(current - 1, 0),
      Home: 0,
      End: last,
    };
    const target = targets[key];
    if (target === undefined || last < 0) {
      return undefined;
    }
    this.key = keys[target];
    return target;
  }
}
