import {
  AfterViewChecked,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  inject,
  Input,
  OnChanges,
  Output,
  QueryList,
  SimpleChanges,
  ViewChild,
  ViewChildren,
  ChangeDetectionStrategy,
} from "@angular/core";
import { Item } from "../../model/wiremock/item";
import { flagsOf, ItemFlags, ItemSummary, summaryOf } from "../../model/wiremock/item-summary";
import { Proxy } from "../../model/wiremock/proxy";
import { RowCursor } from "../../ui/row-cursor";
import { UtilService } from "../../services/util.service";
import { WiremockService } from "../../services/wiremock.service";
import { MessageService } from "../message/message.service";

interface ListRow {
  item: Item;
  summary: ItemSummary;
  flags: ItemFlags;
}

@Component({
  selector: "wm-list-view",
  templateUrl: "./list-view.component.html",
  styleUrls: ["./list-view.component.scss"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class ListViewComponent implements OnChanges, AfterViewChecked {
  @Input()
  items?: Item[];

  filteredItems?: Item[];
  /** The items of the page. */
  rows: ListRow[] = [];
  readonly cursor = new RowCursor();

  @Input()
  activeItem?: Item;
  activeItemChanged = false;

  pageSize = 20;

  page = 1;

  @Output()
  activeItemChange: EventEmitter<Item> = new EventEmitter();

  /** The user chose an item, also if it is the active one already. */
  @Output()
  itemOpen: EventEmitter<Item> = new EventEmitter();

  @ViewChild("childrenContainer")
  childrenContainer!: ElementRef;

  @ViewChildren("listChildren")
  listChildren!: QueryList<ElementRef>;

  private readonly changeDetector = inject(ChangeDetectorRef);

  constructor(
    private wiremockService: WiremockService,
    private messageService: MessageService
  ) {}

  selectActiveItem(item: Item, open = false) {
    if (open) {
      this.itemOpen.emit(item);
    }
    if (this.activeItem === item) {
      return;
    }
    this.activeItem = item;
    this.activeItemChange.emit(this.activeItem);
  }

  onKeydown(event: KeyboardEvent, item: Item) {
    // not for the buttons in the row
    if (event.target !== event.currentTarget || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      this.selectActiveItem(item, true);
      return;
    }
    const target = this.cursor.move(this.keys(), event.key);
    if (target !== undefined) {
      event.preventDefault();
      this.listChildren.get(target)?.nativeElement.focus();
    }
  }

  private keys(): string[] {
    return this.rows.map(row => row.item.getId());
  }

  ngOnChanges(changes: SimpleChanges): void {
    let changed = false;
    const pageBefore = this.page;

    if (changes["items"] && this.items) {
      if (this.items.length > this.pageSize) {
        const maxPages = Math.ceil(this.items.length / this.pageSize);
        if (maxPages < this.page) {
          this.page = maxPages;
        }
      } else {
        this.page = 1;
      }
      changed = true;
    }

    if (this.activeItem && this.items) {
      const index =
        this.items.findIndex((item: Item) => {
          return item.getId() === this.activeItem?.getId();
        }) + 1;

      this.page = Math.max(1, Math.ceil(index / this.pageSize));

      changed = true;
    }

    if (changed) {
      this.setFilteredItems();
    }
    if (changes["activeItem"] && this.activeItem) {
      this.cursor.key = this.activeItem.getId();
      this.cursor.sync(this.keys());
    }
    // new items alone must not scroll the list back to the active item
    const activeChange = changes["activeItem"];
    const otherActive = activeChange?.previousValue?.getId() !== activeChange?.currentValue?.getId();
    this.activeItemChanged ||= otherActive || this.page !== pageBefore;
  }

  private setFilteredItems() {
    if (this.items) {
      this.filteredItems = this.items.slice((this.page - 1) * this.pageSize, this.page * this.pageSize);
      this.rows = this.filteredItems.map(item => ({ item, summary: summaryOf(item), flags: flagsOf(item) }));
      this.cursor.sync(this.keys(), this.activeItem?.getId());
    }
  }

  onPageChange(page: number) {
    this.page = page;
    this.setFilteredItems();
    if (this.filteredItems) {
      this.selectActiveItem(this.filteredItems[0]);
    }
  }

  ngAfterViewChecked(): void {
    if (this.activeItemChanged) {
      this.activeItemChanged = false;
      // only once after something changed.
      UtilService.scrollIntoView(this.childrenContainer, this.listChildren, this.activeItem);
    }
  }

  setProxy(item: Item, enabled: boolean) {
    const id = item.getId();
    const request = enabled ? this.wiremockService.enableProxy(id) : this.wiremockService.disableProxy(id);
    request.subscribe({
      next: () => {
        if (item instanceof Proxy) {
          item.setProxyEnabled(enabled);
        }
        this.changeDetector.markForCheck();
      },
      error: err => UtilService.showErrorMessage(this.messageService, err),
    });
  }
}
