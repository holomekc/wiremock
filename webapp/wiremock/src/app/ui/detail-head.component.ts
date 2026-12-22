import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { FontAwesomeModule } from "@fortawesome/angular-fontawesome";
import { PaneService } from "./pane.service";

/** Head of the detail: Back on a phone, otherwise a button that hides the list. Slots [wmTitle] and [wmActions]. */
@Component({
  selector: "wm-detail-head",
  imports: [FontAwesomeModule],
  template: `<button type="button" class="btn btn-ghost wmBack" aria-label="Back" (click)="pane.closeDetail()">
      <fa-icon icon="arrow-left"></fa-icon>
    </button>
    <button
      type="button"
      class="btn btn-ghost wmToggleList"
      title="Toggle list"
      aria-label="Toggle list"
      [attr.aria-expanded]="!pane.listHidden()"
      (click)="pane.toggleList()">
      <fa-icon icon="table-columns"></fa-icon>
    </button>
    <ng-content select="[wmTitle]"></ng-content>
    <div class="wmHeadActions"><ng-content select="[wmActions]"></ng-content></div>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DetailHeadComponent {
  protected readonly pane = inject(PaneService);
}
