import {
  afterNextRender,
  Component,
  ContentChild,
  effect,
  ElementRef,
  EventEmitter,
  inject,
  Injector,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  SimpleChanges,
  TemplateRef,
  ViewChild,
  ChangeDetectionStrategy,
} from "@angular/core";
import { Item } from "../../model/wiremock/item";
import { UtilService } from "../../services/util.service";
import { SearchEvent } from "../../model/wiremock/search-event";
import { FormControl } from "@angular/forms";
import { debounceTime, takeUntil } from "rxjs/operators";
import { ActivatedRoute, Params, Router } from "@angular/router";
import { SearchService } from "../../services/search.service";
import { Subject } from "rxjs/internal/Subject";
import { UnsavedChanges } from "../../interfaces/unsaved-changes";
import { PaneService } from "../../ui/pane.service";

/** Step of the arrow keys on the grip in px. */
const GRIP_STEP = 16;

@Component({
  selector: "wm-layout",
  templateUrl: "./layout.component.html",
  styleUrls: ["./layout.component.scss"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  host: { "[class.wmListHidden]": "pane.listHidden()", "[class.wmDetailOpen]": "pane.detailOpen()" },
})
export class LayoutComponent implements OnInit, OnChanges, OnDestroy {
  protected readonly Pane = PaneService;
  protected readonly pane = inject(PaneService);
  private readonly injector = inject(Injector);

  private ngUnsubscribe: Subject<boolean> = new Subject();

  @ContentChild("content") content!: TemplateRef<{
    $implicit: Item | undefined;
  }>;
  /** Buttons next to the search. */
  @ContentChild("listActions") listActions?: TemplateRef<unknown>;
  /** Entries for the menu next to the search: button.dropdown-item. */
  @ContentChild("listMenu") listMenu?: TemplateRef<unknown>;
  /** A line below the search. */
  @ContentChild("listFilter") listFilter?: TemplateRef<unknown>;
  /** Shown in a head above the content. Without it the content needs its own <wm-detail-head>. */
  @ContentChild("actions") actions?: TemplateRef<{
    $implicit: Item | undefined;
  }>;

  @ViewChild("listPane") private listPane!: ElementRef<HTMLElement>;
  @ViewChild("detailPane") private detailPane!: ElementRef<HTMLElement>;

  @Input()
  items?: Item[];

  filteredItems?: Item[];

  activeItem?: Item;

  @Input()
  supportsTreeView = false;

  @Input()
  supportsListView = true;

  @Input()
  activeItemId?: string;

  /** For a page with a draft: the selection only changes when the user chooses another item, and asks before. */
  @Input()
  unsaved?: UnsavedChanges;

  /** Chosen, but the user is still asked about the unsaved changes. */
  protected pendingItem?: Item;

  @Output()
  activeItemChange: EventEmitter<Item> = new EventEmitter();

  /** Show the items in folders, if the page supports both views. */
  folders = true;

  private dragStart?: { x: number; width: number };

  search = new FormControl();

  caseSensitiveSearchEnabled = false;
  searchClearVisible = false;

  lastSearch?: string;

  constructor(
    private searchService: SearchService,
    private activatedRoute: ActivatedRoute,
    private router: Router
  ) {
    let wasOpen = false;
    effect(() => {
      const open = this.pane.detailOpen();
      if (wasOpen && !open && this.pane.isPhone()) {
        this.focusAfterRender(() => this.listPane.nativeElement.querySelector("li[tabindex='0']"));
      }
      wasOpen = open;
    });
  }

  protected showTree(): boolean {
    // results of a search must not hide in closed folders
    return this.supportsTreeView && (!this.supportsListView || (this.folders && !this.lastSearch));
  }

  /** Phone: shows the detail instead of the list. */
  protected openDetail() {
    this.pane.openDetail();
    if (this.pane.isPhone()) {
      this.focusAfterRender(() => this.detailPane.nativeElement);
    }
  }

  private focusAfterRender(find: () => HTMLElement | null) {
    afterNextRender(() => find()?.focus(), { injector: this.injector });
  }

  protected startDrag(event: PointerEvent) {
    if (event.button === 0) {
      (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
      this.dragStart = { x: event.clientX, width: this.pane.width() };
    }
  }

  protected drag(event: PointerEvent) {
    if (this.dragStart) {
      this.pane.resize(this.dragStart.width + event.clientX - this.dragStart.x);
    }
  }

  protected endDrag() {
    if (this.dragStart) {
      this.dragStart = undefined;
      this.pane.saveWidth();
    }
  }

  protected onGripKeydown(event: KeyboardEvent) {
    const widths: Record<string, number> = {
      ArrowLeft: this.pane.width() - GRIP_STEP,
      ArrowRight: this.pane.width() + GRIP_STEP,
      Home: PaneService.MIN_WIDTH,
      End: PaneService.MAX_WIDTH,
    };
    const width = widths[event.key];
    if (width !== undefined) {
      event.preventDefault();
      this.setWidth(width);
    }
  }

  protected setWidth(width: number) {
    this.pane.resize(width);
    this.pane.saveWidth();
  }

  ngOnInit() {
    this.search.valueChanges.pipe(takeUntil(this.ngUnsubscribe), debounceTime(200)).subscribe(next => {
      this.lastSearch = next;
      this.onSearchChanged(new SearchEvent(next, this.caseSensitiveSearchEnabled));
    });

    this.search.valueChanges.pipe(takeUntil(this.ngUnsubscribe)).subscribe(next => {
      this.searchClearVisible = Boolean(next);
    });

    let opened = false;
    this.activatedRoute.queryParams.pipe(takeUntil(this.ngUnsubscribe)).subscribe((params: Params) => {
      if (this.unsaved && this.items && (this.activeItem || this.unsaved.detached)) {
        this.followLink(params["active"]);
        return;
      }
      this.activeItemId = params["active"];
      // A link to an item shows its detail. Later changes come from the selection of this component.
      if (!this.activeItemId) {
        this.pane.closeDetail();
      } else if (!opened) {
        this.pane.openDetail();
      }
      opened = true;
      if (this.items && this.items?.length > 0) {
        this.setActiveItemById(this.activeItemId, UtilService.isDefined(this.activeItemId));
      }
    });

    this.searchService.search$.pipe(takeUntil(this.ngUnsubscribe)).subscribe(newSearch => {
      if (UtilService.isDefined(newSearch)) {
        this.lastSearch = newSearch;
        this.search.setValue(newSearch);
      }
    });
  }

  /** A link or the browser history leads to an item of a page with a draft. */
  private followLink(id: string | undefined) {
    if (this.unsaved?.detached && !id) {
      return;
    }
    if (!id) {
      this.pane.closeDetail();
    }
    const item = this.items?.find(candidate => candidate.getId() === id);
    if (item && item.getId() !== this.activeItem?.getId()) {
      this.choose(item);
    } else {
      this.setActiveItem(this.activeItem);
    }
  }

  /** The user wants another item. */
  protected choose(item: Item) {
    const unsaved = this.unsaved;
    if (!unsaved?.dirty || (!unsaved.detached && item?.getId() === this.activeItem?.getId())) {
      this.onActiveItemChange(item);
      return;
    }
    this.pendingItem = item;
    unsaved.confirmLeave().subscribe(leave => {
      this.pendingItem = undefined;
      if (leave) {
        // the list may have been loaded again in the meantime
        this.onActiveItemChange(this.items?.find(current => current.getId() === item.getId()) ?? item);
      } else {
        this.setActiveItem(this.activeItem);
      }
    });
  }

  private setActiveItemById(itemId: string | undefined, noClear = false) {
    if (this.filteredItems) {
      this.setActiveItem(UtilService.getActiveItem(this.filteredItems, itemId));
    } else if (!noClear) {
      this.setActiveItem();
    }
  }

  private setActiveItem(item?: Item) {
    this.activeItem = item;
    if (this.activeItem) {
      this.activeItemId = this.activeItem.getId();
      const currentUrl = this.router.url;
      const newPath = this.router.url.split("?")[0];

      if (
        currentUrl.indexOf(newPath) === -1 ||
        (currentUrl.indexOf(newPath) > -1 && currentUrl.indexOf(this.activeItemId) === -1)
      ) {
        // merge keeps other query params, like the journal filter
        this.router.navigate([newPath], {
          queryParams: { active: this.activeItemId },
          queryParamsHandling: "merge",
        });
      }
    } else {
      this.activeItemId = undefined;
      if (this.router.parseUrl(this.router.url).queryParamMap.has("active")) {
        this.router.navigate([this.router.url.split("?")[0]], {
          queryParams: { active: null },
          queryParamsHandling: "merge",
        });
      }
    }
  }

  ngOnChanges(changes: SimpleChanges) {
    if (!changes) {
      return;
    }
    if (
      changes["items"] &&
      !changes["items"].firstChange &&
      (changes["items"].currentValue || changes["items"].previousValue)
    ) {
      // We only update filteredItems when actual items changed. activeItemId can be set but it is only a suggestion. This component
      // is responsible for selecting items
      this.onSearchChanged(new SearchEvent(this.lastSearch, this.caseSensitiveSearchEnabled));
    }
  }

  onSearchChanged(search: SearchEvent) {
    if (this.items) {
      if (search && search.text) {
        this.filteredItems = UtilService.deepSearch(this.items, search.text, search.caseSensitive);
      } else {
        this.filteredItems = UtilService.deepSearch(this.items, "", false);
      }
    }

    if (this.unsaved && this.keepsActiveItem()) {
      return;
    }

    if (this.filteredItems && this.filteredItems.length > 0) {
      const foundIndex = this.filteredItems.findIndex((item: Item) => {
        return UtilService.isDefined(this.activeItemId) && item.getId() === this.activeItemId;
      });

      if (foundIndex > -1) {
        // We need to set it although it is found because the actual object may be replaced
        this.onActiveItemChange(this.filteredItems[foundIndex]);
      } else {
        this.onActiveItemChange(this.filteredItems[0]);
      }
    } else {
      this.onActiveItemChange();
    }
  }

  private keepsActiveItem(): boolean {
    const current = this.items?.find(item => item.getId() === this.activeItemId);
    if (this.unsaved?.detached) {
      return true;
    }
    if (current) {
      this.onActiveItemChange(current);
    }
    return !!current || !!this.unsaved?.dirty;
  }

  onActiveItemChange(item?: Item) {
    this.setActiveItem(item);
    this.activeItemChange.emit(this.activeItem);
  }

  onCaseSensitiveChanged() {
    this.caseSensitiveSearchEnabled = !this.caseSensitiveSearchEnabled;
    this.onSearchChanged(new SearchEvent(this.search.value, this.caseSensitiveSearchEnabled));
  }

  clearSearch() {
    this.search.setValue("");
  }

  ngOnDestroy(): void {
    this.ngUnsubscribe.next(true);
    this.ngUnsubscribe.complete();
  }
}
