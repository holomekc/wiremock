export interface Item {
  getTitle(): string;

  getSubtitle(): string;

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
