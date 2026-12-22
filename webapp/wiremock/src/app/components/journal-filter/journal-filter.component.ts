import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
} from "@angular/core";
import { Subject } from "rxjs";
import { debounceTime, takeUntil } from "rxjs/operators";
import { JournalFilter } from "../../model/journal-filter";

const CUSTOM = "custom";

/** Structured filter for Matched and Unmatched. Emits a new filter, the parent puts it into the route. */
@Component({
  selector: "wm-journal-filter",
  templateUrl: "./journal-filter.component.html",
  styleUrls: ["./journal-filter.component.scss"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class JournalFilterComponent implements OnChanges, OnDestroy {
  static readonly METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS", "TRACE"];
  static readonly SINCE_CHOICES = [
    { value: "", label: "Any time" },
    { value: "5m", label: "Last 5 min" },
    { value: "15m", label: "Last 15 min" },
    { value: "60m", label: "Last 60 min" },
    { value: CUSTOM, label: "Since…" },
  ];

  @Input() filter = new JournalFilter();
  /** Unmatched requests all got the same no-match answer: no status to filter by. */
  @Input() showStatus = true;
  /** Requests in the list after all filters and the search. */
  @Input() shown?: number;
  /** Requests loaded from the server. */
  @Input() loaded?: number;
  /** Requests in the journal. */
  @Input() total?: number;
  @Output() filterChange = new EventEmitter<JournalFilter>();

  methods = JournalFilterComponent.METHODS;
  sinceChoices = JournalFilterComponent.SINCE_CHOICES;
  CUSTOM = CUSTOM;

  selectedMethods: string[] = [];
  status?: string;
  sinceChoice = "";
  customSince?: string;
  url?: string;
  urlRegex = false;

  private typing$ = new Subject<void>();
  private ngUnsubscribe = new Subject<void>();

  constructor() {
    this.typing$.pipe(debounceTime(300), takeUntil(this.ngUnsubscribe)).subscribe(() => this.emit());
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes["filter"]) {
      const filter = this.filter;
      this.selectedMethods = [...filter.methods];
      this.status = filter.status;
      this.url = filter.url;
      this.urlRegex = filter.urlRegex;
      const relative = JournalFilterComponent.SINCE_CHOICES.some(choice => choice.value === (filter.since ?? ""));
      this.sinceChoice = relative ? (filter.since ?? "") : CUSTOM;
      this.customSince = relative ? undefined : JournalFilterComponent.toLocalInput(filter.since);
    }
  }

  methodsLabel(): string {
    return this.selectedMethods.length > 0 ? this.selectedMethods.join(", ") : "All methods";
  }

  isMethodSelected(method: string): boolean {
    return this.selectedMethods.includes(method);
  }

  toggleMethod(method: string) {
    this.selectedMethods = this.isMethodSelected(method)
      ? this.selectedMethods.filter(selected => selected !== method)
      : [...this.selectedMethods, method];
    this.emit();
  }

  changeSince(choice: string) {
    this.sinceChoice = choice;
    // A custom since is emitted once it has a date.
    if (choice !== CUSTOM) {
      this.customSince = undefined;
      this.emit();
    }
  }

  changeCustomSince(value: string) {
    this.customSince = value;
    this.emit();
  }

  changeUrl(value: string) {
    this.url = value;
    this.typing$.next();
  }

  changeStatus(value: string) {
    this.status = value;
    this.typing$.next();
  }

  changeUrlRegex(urlRegex: boolean) {
    this.urlRegex = urlRegex;
    this.emit();
  }

  reset() {
    this.filterChange.emit(new JournalFilter());
  }

  isUrlInvalid(): boolean {
    return !new JournalFilter({ url: this.url, urlRegex: this.urlRegex }).isUrlRegexValid();
  }

  ngOnDestroy(): void {
    this.ngUnsubscribe.next();
    this.ngUnsubscribe.complete();
  }

  private emit() {
    this.filterChange.emit(
      new JournalFilter({
        methods: this.selectedMethods,
        status: this.showStatus ? this.status : undefined,
        since: this.sinceChoice === CUSTOM ? JournalFilterComponent.toIso(this.customSince) : this.sinceChoice,
        url: this.url,
        urlRegex: this.urlRegex,
      })
    );
  }

  /** datetime-local value (local time) to ISO. */
  private static toIso(localValue?: string): string | undefined {
    const date = localValue ? new Date(localValue) : undefined;
    return date && !isNaN(date.getTime()) ? date.toISOString() : undefined;
  }

  /** ISO to datetime-local value (local time). */
  private static toLocalInput(iso?: string): string | undefined {
    const date = iso ? new Date(iso) : undefined;
    if (!date || isNaN(date.getTime())) {
      return undefined;
    }
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
    return local.toISOString().substring(0, 16);
  }
}
