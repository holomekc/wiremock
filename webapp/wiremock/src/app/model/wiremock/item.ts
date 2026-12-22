import { ItemSummary } from "./item-summary";

export interface Item {
  getTitle(): string;

  getSubtitle(): string;

  /** Parts of the item for its row in a list. Without it the row shows title and subtitle. */
  getSummary?(): ItemSummary;

  getId(): string;

  getCode(): string;

  isProxy(): boolean;

  isProxyEnabled(): boolean;

  hasFolderDefinition(): boolean;

  getFolderName(): string | undefined;

  hasFile(): boolean;

  getBodyFileName(): string | undefined;

  /** Free text comment. Only items that support comments implement it. */
  getComment?(): string | undefined;

  isPersistent(): boolean;

  isHighPrio(): boolean;

  isLowPrio(): boolean;
}
