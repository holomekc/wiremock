import { ChangeDetectionStrategy, Component, computed, input, signal } from "@angular/core";
import xmlFormat from "xml-formatter";
import { parseJson } from "../../model/json-number";
import { toText } from "../../model/stub-form/json-tree";

const FOLD_CHARS = 3000;
/** Colouring a larger text blocks the browser. */
const HIGHLIGHT_CHARS = 100_000;

interface FormattedBody {
  text: string;
  language?: "json" | "xml";
}

/** A body, formatted if it is JSON or XML. Long ones are folded. */
@Component({
  selector: "wm-request-body",
  template: `@if (language(); as language) {
      <pre class="wmBody"><code [highlight]="shown()" [language]="language"></code></pre>
    } @else {
      <pre class="wmBody"><code class="hljs">{{ shown() }}</code></pre>
    }
    @if (long()) {
      <button type="button" class="btn btn-ghost wmShowAll" [attr.aria-expanded]="showAll()" (click)="toggleAll()">
        {{ showAll() ? "Show less" : "Show all" }}
      </button>
    }
    @if (formatted().text !== body()) {
      <button type="button" class="btn btn-ghost wmShowRaw" [attr.aria-pressed]="raw()" (click)="raw.set(!raw())">
        Raw
      </button>
    }`,
  styleUrls: ["./request-body.component.scss"],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false,
})
export class RequestBodyComponent {
  readonly body = input.required<string>();
  /** Longer bodies are folded. */
  readonly lines = input(30);

  protected readonly showAll = signal(false);
  protected readonly raw = signal(false);
  protected readonly formatted = computed(() => RequestBodyComponent.format(this.body()));
  private readonly text = computed(() => (this.raw() ? this.body() : this.formatted().text));
  private readonly folded = computed(() =>
    this.text().substring(0, FOLD_CHARS).split("\n").slice(0, this.lines()).join("\n")
  );

  protected readonly long = computed(() => this.folded().length < this.text().length);
  protected readonly shown = computed(() => (this.showAll() ? this.text() : this.folded()));
  protected readonly language = computed(() =>
    this.shown().length > HIGHLIGHT_CHARS ? undefined : this.formatted().language
  );

  protected toggleAll() {
    this.showAll.update(showAll => !showAll);
  }

  private static format(body: string): FormattedBody {
    try {
      return { text: toText(parseJson(body)), language: "json" };
    } catch {
      // no JSON
    }
    if (body.trimStart().startsWith("<")) {
      try {
        const text = xmlFormat(body, { indentation: "  ", collapseContent: true, lineSeparator: "\n" });
        return { text, language: "xml" };
      } catch {
        // no well-formed XML
      }
    }
    return { text: body };
  }
}
