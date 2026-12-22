import { Item } from "./item";
import { UtilService } from "../../services/util.service";
import { Proxy } from "./proxy";
import { ItemSummary } from "./item-summary";
import { format, Locale } from "date-fns";
import { enUS, de } from "date-fns/locale";

let allLocales: { [key: string]: Locale } = {
  enUS: enUS,
  de: de,
};
import("date-fns/locale").then(locales => {
  allLocales = locales;
});

export class LoggedRequest extends Proxy implements Item {
  url!: string;
  absoluteUrl!: string;
  clientIp!: string;
  method!: string;
  headers: any;
  cookies: any;
  queryParams: any;
  body!: string;
  bodyAsBase64!: string;
  browserProxyRequest!: boolean;
  loggedDate: any;
  date!: string;
  protocol!: string;
  multiparts!: any[];

  constructor() {
    super();
  }

  getTitle(): string {
    return this.url;
  }

  getSubtitle(): string {
    return this.getSoapMethod() ?? "method=" + this.method;
  }

  getSummary(): ItemSummary {
    return {
      method: this.method,
      url: this.url,
      wrap: true,
      noMatch: true,
      note: this.getSoapMethod(),
      time: format(this.loggedDate, "HH:mm:ss"),
    };
  }

  private getSoapMethod(): string | undefined {
    return UtilService.isDefined(this.body) ? UtilService.getSoapMethodRegex().exec(this.body)?.[2] : undefined;
  }

  getId(): string {
    // value exists in transient layer. This way we skip typescripts type safety.

    return (this as any).id;
  }

  getCode(): string {
    return UtilService.itemModelStringify(this);
  }

  /** Decoded values per query parameter, preferring what the journal parsed over the url. */
  queryValues(): { [key: string]: string[] } {
    const values: { [key: string]: string[] } = {};
    if (this.queryParams) {
      for (const parameter of Object.values<any>(this.queryParams)) {
        values[parameter.key] = parameter.values;
      }
      return values;
    }
    const queryIndex = this.url.indexOf("?");
    if (queryIndex > -1) {
      new URLSearchParams(this.url.substring(queryIndex + 1)).forEach((value, key) => {
        (values[key] = values[key] || []).push(value);
      });
    }
    return values;
  }

  hasFolderDefinition(): boolean {
    return false;
  }

  getFolderName(): string | undefined {
    return undefined;
  }

  deserialize(unchecked: LoggedRequest): LoggedRequest {
    // We hide the journal id in a "transient" layer. A stable id keeps the selection when the journal reloads.
    UtilService.transient(this, "id", (unchecked as any).id || UtilService.generateUUID());
    this.url = unchecked.url;
    this.absoluteUrl = unchecked.absoluteUrl;
    this.clientIp = unchecked.clientIp;
    this.method = unchecked.method;
    this.headers = unchecked.headers;
    this.cookies = unchecked.cookies;
    this.queryParams = unchecked.queryParams;
    this.body = unchecked.body;
    this.bodyAsBase64 = unchecked.bodyAsBase64;
    this.browserProxyRequest = unchecked.browserProxyRequest;
    this.loggedDate = unchecked.loggedDate;

    this.date = format(this.loggedDate, "P pppp", {
      locale: this.getLocale(),
    });
    this.protocol = unchecked.protocol;
    this.multiparts = unchecked.multiparts;

    return this;
  }

  private getLocale(): Locale {
    const locale = navigator.language.replace("-", "");
    const rootLocale = locale.substring(0, 2);

    return allLocales[locale] || allLocales[rootLocale] || allLocales["enUS"] || enUS;
  }

  getBodyFileName(): string | undefined {
    return undefined;
  }

  hasFile(): boolean {
    return false;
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
