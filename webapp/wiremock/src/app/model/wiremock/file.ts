import { Item } from "./item";

export class File implements Item {
  name!: string;
  /** Name with "/" on every system. */
  path!: string;
  fileName!: string;
  folderName?: string;
  extension!: string;

  /** Has changes that are not on the server. */
  unsaved = false;

  /** @param name as the server knows it. A server on Windows separates folders with a backslash. */
  constructor(name: string) {
    this.name = name;
    this.path = name.replace(/\\/g, "/");
    const lastIndexOf = this.path.lastIndexOf("/");
    this.fileName = this.path.substring(lastIndexOf + 1);
    this.folderName = lastIndexOf === -1 ? undefined : this.path.substring(0, lastIndexOf);
    this.extension = this.getExtension(this.fileName);
  }

  getBodyFileName(): string | undefined {
    return this.name;
  }

  getCode(): string {
    return "";
  }

  getFolderName(): string | undefined {
    return this.folderName;
  }

  getId(): string {
    return this.path;
  }

  getSubtitle(): string {
    return this.unsaved ? "Unsaved" : "";
  }

  getTitle(): string {
    return this.fileName;
  }

  hasFile(): boolean {
    return false;
  }

  hasFolderDefinition(): boolean {
    return true;
  }

  isProxy(): boolean {
    return false;
  }

  isProxyEnabled(): boolean {
    return false;
  }

  private getExtension(fileName: string) {
    const dot = fileName.lastIndexOf(".");

    if (dot === -1) {
      // we assume txt extension if none is set. This is just for reading purposes.
      return "txt";
    }
    return fileName.substring(fileName.lastIndexOf(".") + 1, fileName.length);
  }

  isPersistent(): boolean {
    return false;
  }

  isHighPrio(): boolean {
    return false;
  }
  isLowPrio(): boolean {
    return false;
  }
}
