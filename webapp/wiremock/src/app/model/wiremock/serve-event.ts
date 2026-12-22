import { StubMapping } from "./stub-mapping";
import { ResponseDefinition } from "./response-definition";
import { Item } from "./item";
import { LoggedRequest } from "./logged-request";
import { LoggedResponse } from "./logged-response";
import { UtilService } from "../../services/util.service";
import { Proxy } from "./proxy";
import { ItemSummary } from "./item-summary";

export class ServeEvent extends Proxy implements Item {
  id!: string;
  request!: LoggedRequest;
  // Undefined when the request was passed through to its original destination by the browser proxy
  // (--enable-browser-proxying): WireMock then journals it as matched, but without a stub mapping.
  stubMapping?: StubMapping;
  responseDefinition!: ResponseDefinition;
  response!: LoggedResponse;
  wasMatched!: boolean;

  constructor() {
    super();
  }

  getTitle(): string {
    return this.stubMapping?.name || this.request.url;
  }

  getSubtitle(): string {
    let suffix = "";
    if (this.isPassThrough()) {
      suffix = ", passed through";
    } else if (this.stubMapping?.name) {
      suffix = `, url=${this.request.url}`;
    }

    return `${this.request.getSubtitle()}, status=${this.response.status}${suffix}`;
  }

  getSummary(): ItemSummary {
    const request = this.request.getSummary();
    return {
      ...request,
      noMatch: undefined,
      status: this.response.status,
      ok: this.response.status < 400,
      note: this.isPassThrough() ? "Passed through" : (this.stubMapping?.name ?? request.note),
    };
  }

  getId(): string {
    return this.id;
  }

  getCode(): string {
    return UtilService.itemModelStringify(this);
  }

  hasFolderDefinition(): boolean {
    return false;
  }

  getFolderName(): string | undefined {
    return undefined;
  }

  deserialize(unchecked: ServeEvent): ServeEvent {
    this.id = unchecked.id;
    this.request = new LoggedRequest().deserialize(unchecked.request);
    this.stubMapping = unchecked.stubMapping ? new StubMapping().deserialize(unchecked.stubMapping) : undefined;
    this.responseDefinition = unchecked.responseDefinition;
    this.response = unchecked.response;
    this.wasMatched = unchecked.wasMatched;

    // We do not want proxy feature for served events
    // if (UtilService.isDefined(this.responseDefinition.proxyBaseUrl)) {
    //   this.setProxy(true);
    // }

    return this;
  }

  getBodyFileName(): string | undefined {
    return this.responseDefinition.bodyFileName;
  }

  hasFile(): boolean {
    return this.responseDefinition.bodyFileName !== undefined;
  }

  isPersistent(): boolean {
    return this.stubMapping?.persistent === true;
  }

  isHighPrio(): boolean {
    return this.stubMapping?.priority !== undefined && this.stubMapping.priority < 5;
  }

  isLowPrio(): boolean {
    return this.stubMapping?.priority !== undefined && this.stubMapping.priority > 5;
  }

  /** The request matched no stub and was forwarded to its original destination by the browser proxy. */
  isPassThrough(): boolean {
    return this.stubMapping === undefined;
  }
}
