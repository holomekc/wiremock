import { UtilService } from "../../services/util.service";
import { Item } from "./item";

/** What a row in the tree or the list shows about an item. */
export interface ItemSummary {
  /** Plain title. If set, only text and note are shown. */
  text?: string;
  name?: string;
  method?: string;
  url?: string;
  /** The url is the title of the row and wraps, otherwise it has one line with its end always visible. */
  wrap?: boolean;
  status?: number;
  /** Colours the status. */
  ok?: boolean;
  noMatch?: boolean;
  note?: string;
  time?: string;
}

/** Marks at the end of a row. */
export interface ItemFlags {
  priority?: "high" | "low";
  /** First line of the comment. */
  comment?: string;
  file?: boolean;
  persistent?: boolean;
}

/** The own summary of an item, otherwise its title and subtitle. */
export const summaryOf = (item: Item): ItemSummary =>
  withoutEmpty(item.getSummary?.() ?? { text: item.getTitle(), note: item.getSubtitle() });

export const flagsOf = (item: Item): ItemFlags =>
  withoutEmpty({
    priority: item.isHighPrio() ? "high" : item.isLowPrio() ? "low" : undefined,
    comment: UtilService.firstLine(item.getComment?.()),
    file: item.hasFile() || undefined,
    persistent: item.isPersistent() || undefined,
  });

const withoutEmpty = <T extends object>(value: T): T =>
  Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined && v !== null && v !== "")) as T;
