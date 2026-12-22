import { ChangeDetectionStrategy, Component, inject, Input, OnChanges, SimpleChanges } from "@angular/core";
import { StubMapping } from "../../model/wiremock/stub-mapping";
import { WiremockService } from "../../services/wiremock.service";
import { Message, MessageService, MessageType } from "../message/message.service";
import { UtilService } from "../../services/util.service";
import { copy } from "../../model/stub-form/json-tree";
import { MappingHelperService } from "../mappings/mapping-helper.service";

/** Edits the free text comment of a mapping and saves it with the whole mapping (PUT /__admin/mappings/{id}). */
@Component({
  selector: "wm-mapping-comment",
  templateUrl: "./mapping-comment.component.html",
  styleUrls: ["./mapping-comment.component.scss"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class MappingCommentComponent implements OnChanges {
  @Input({ required: true })
  mapping!: StubMapping;

  /** The comment as stored in the mapping. */
  saved = "";
  /** The comment as typed by the user. */
  draft = "";
  saving = false;

  private wiremockService = inject(WiremockService);
  private messageService = inject(MessageService);

  ngOnChanges(changes: SimpleChanges): void {
    const change = changes["mapping"];
    if (!change) {
      return;
    }
    const previous = change.previousValue as StubMapping | undefined;
    const comment = this.mapping.getComment() ?? "";
    // A reload of the same mapping must not throw away what the user is typing.
    if (!previous || previous.getId() !== this.mapping.getId() || this.draft === this.saved) {
      this.draft = comment;
    }
    this.saved = comment;
  }

  get readOnly(): boolean {
    return this.mapping.isProxy() && !this.mapping.isProxyEnabled();
  }

  get dirty(): boolean {
    return this.draft !== this.saved;
  }

  save(): void {
    if (!this.dirty || this.saving || this.readOnly) {
      return;
    }
    // work on a copy, the shown mapping changes only with the reload after the save
    const json = MappingHelperService.helperSetComment(copy(this.mapping.getRaw()) as StubMapping, this.draft);
    this.saving = true;
    this.wiremockService.saveMapping(this.mapping.getId(), JSON.stringify(json)).subscribe({
      next: () => {
        this.saving = false;
        this.saved = this.draft;
        this.messageService.setMessage(new Message("Comment saved", MessageType.INFO));
      },
      error: err => {
        this.saving = false;
        UtilService.showErrorMessage(this.messageService, err);
      },
    });
  }

  revert(): void {
    this.draft = this.saved;
  }
}
