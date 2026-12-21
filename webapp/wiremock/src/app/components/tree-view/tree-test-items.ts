import { Item } from "../../model/wiremock/item";

/** Minimal item for tree tests. Only used by specs. */
export class TreeTestItem implements Item {
  titleCalls = 0;
  subtitleCalls = 0;

  constructor(
    private id: string,
    private folder?: string
  ) {}

  getTitle(): string {
    this.titleCalls++;
    return "title-" + this.id;
  }

  getSubtitle(): string {
    this.subtitleCalls++;
    return "subtitle-" + this.id;
  }

  getId(): string {
    return this.id;
  }

  getCode(): string {
    return "";
  }

  isProxy(): boolean {
    return false;
  }

  isProxyEnabled(): boolean {
    return false;
  }

  hasFolderDefinition(): boolean {
    return this.folder !== undefined;
  }

  getFolderName(): string | undefined {
    return this.folder;
  }

  hasFile(): boolean {
    return false;
  }

  getBodyFileName(): string | undefined {
    return undefined;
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

/**
 * Creates `count` items spread over 200 nested leaf folders (team-0..9/service-0..3/v0..4) like a large
 * WireMock instance with many mappings.
 */
export const createNestedItems = (count: number): TreeTestItem[] => {
  const folders: string[] = [];
  for (let team = 0; team < 10; team++) {
    for (let service = 0; service < 4; service++) {
      for (let version = 0; version < 5; version++) {
        folders.push(`/team-${team}/service-${service}/v${version}`);
      }
    }
  }
  const items: TreeTestItem[] = [];
  for (let i = 0; i < count; i++) {
    items.push(new TreeTestItem("mapping-" + i, folders[i % folders.length]));
  }
  return items;
};
