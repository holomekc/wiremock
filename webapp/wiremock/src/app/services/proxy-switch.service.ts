import { inject, Injectable } from "@angular/core";
import { Observable, Subject } from "rxjs";
import { tap } from "rxjs/operators";
import { Item } from "../model/wiremock/item";
import { Proxy } from "../model/wiremock/proxy";
import { WiremockService } from "./wiremock.service";

export interface ProxySwitched {
  id: string;
  on: boolean;
}

/** Switches the proxy of an item in the list. The page listens, because a refresh can be off. */
@Injectable({ providedIn: "root" })
export class ProxySwitchService {
  private readonly wiremockService = inject(WiremockService);
  private readonly subject = new Subject<ProxySwitched>();
  readonly switched$ = this.subject.asObservable();

  switch(item: Item, on: boolean): Observable<unknown> {
    const id = item.getId();
    return (on ? this.wiremockService.enableProxy(id) : this.wiremockService.disableProxy(id)).pipe(
      tap(() => {
        if (item instanceof Proxy) {
          item.setProxyEnabled(on);
        }
        this.subject.next({ id, on });
      })
    );
  }
}
