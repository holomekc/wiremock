import { Params } from "@angular/router";

export interface JournalFilterValues {
  methods?: string[];
  status?: string;
  since?: string;
  url?: string;
  urlRegex?: boolean;
}

/** What the filter looks at in a matched or unmatched request. */
export interface JournalEntry {
  method: string;
  url: string;
  status?: number;
  /** Epoch millis. */
  loggedDate?: number;
}

const RELATIVE_SINCE = /^(\d+)m$/;
const STATUS_CLASS = /^([1-5])xx$/i;
const STATUS_CODE = /^\d{3}$/;

/**
 * Structured filter of the request journal, kept in the route's query params so a filtered view
 * can be shared. since also goes to the server, everything else filters the loaded requests.
 */
export class JournalFilter {
  /** Empty keeps all methods. */
  methods: string[];
  /** Comma separated classes (2xx) or codes (404). */
  status?: string;
  /** Minutes back (15m) or an ISO date. */
  since?: string;
  url?: string;
  urlRegex: boolean;

  constructor(values: JournalFilterValues = {}) {
    this.methods = values.methods ?? [];
    this.status = values.status || undefined;
    this.since = values.since || undefined;
    this.url = values.url || undefined;
    this.urlRegex = values.urlRegex ?? false;
  }

  static fromParams(params: Params): JournalFilter {
    return new JournalFilter({
      methods: params["method"] ? String(params["method"]).split(",").filter(Boolean) : [],
      status: params["status"],
      since: params["since"],
      url: params["url"],
      urlRegex: params["urlRegex"] === "true",
    });
  }

  /** Unset filters are null, so merging them into the route removes them. */
  toParams(): Params {
    return {
      method: this.methods.length > 0 ? this.methods.join(",") : null,
      status: this.status ?? null,
      since: this.since ?? null,
      url: this.url ?? null,
      urlRegex: this.urlRegex ? "true" : null,
    };
  }

  isActive(): boolean {
    return this.methods.length > 0 || !!this.status || !!this.since || !!this.url;
  }

  sinceDate(now: Date): Date | undefined {
    if (!this.since) {
      return undefined;
    }
    const relative = RELATIVE_SINCE.exec(this.since);
    if (relative) {
      return new Date(now.getTime() - Number(relative[1]) * 60_000);
    }
    const absolute = new Date(this.since);
    return isNaN(absolute.getTime()) ? undefined : absolute;
  }

  isUrlRegexValid(): boolean {
    return !this.urlRegex || this.urlRegExp() !== undefined;
  }

  matches(entry: JournalEntry, sinceDate?: Date): boolean {
    return this.predicate(sinceDate)(entry);
  }

  /** matches for many entries: reads the filter once. */
  predicate(sinceDate?: Date): (entry: JournalEntry) => boolean {
    const matchesStatus = this.statusPredicate();
    const matchesUrl = this.urlPredicate();
    const since = sinceDate?.getTime();
    return entry =>
      (this.methods.length === 0 || this.methods.includes(entry.method)) &&
      matchesStatus(entry.status) &&
      (since === undefined || entry.loggedDate === undefined || entry.loggedDate > since) &&
      matchesUrl(entry.url);
  }

  private statusPredicate(): (status?: number) => boolean {
    const tokens = (this.status || "")
      .split(",")
      .map(token => token.trim())
      .filter(token => STATUS_CLASS.test(token) || STATUS_CODE.test(token));
    if (tokens.length === 0) {
      return () => true;
    }
    return status =>
      status !== undefined &&
      tokens.some(token => {
        const statusClass = STATUS_CLASS.exec(token);
        return statusClass ? Math.floor(status / 100) === Number(statusClass[1]) : Number(token) === status;
      });
  }

  private urlPredicate(): (url: string) => boolean {
    const text = this.url;
    if (!text) {
      return () => true;
    }
    if (this.urlRegex) {
      const regex = this.urlRegExp();
      return url => regex?.test(url) ?? false;
    }
    const lowerText = text.toLowerCase();
    return url => url.toLowerCase().includes(lowerText);
  }

  private urlRegExp(): RegExp | undefined {
    try {
      return new RegExp(this.url || "");
    } catch {
      return undefined;
    }
  }
}
