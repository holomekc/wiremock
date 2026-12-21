import {
  AfterViewChecked,
  Component,
  ElementRef,
  EventEmitter,
  HostBinding,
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
import { UtilService } from "../../services/util.service";
import { WiremockService } from "../../services/wiremock.service";
import { MessageService } from "../message/message.service";
import { Tree } from "../../model/tree/tree";
import { Root } from "../../model/tree/root";
import { TreeNode } from "../../model/tree/tree-node";
import { Folder } from "../../model/tree/folder";
import { TreeHelper } from "./tree-helper";
import { StubMapping } from "../../model/wiremock/stub-mapping";

/** A visible line of the tree with everything the template needs, computed once per node. */
export interface TreeRow {
  node: TreeNode;
  /** Stable across reloads, so Angular keeps the DOM of unchanged rows. */
  key: string;
  title: string;
  subtitle: string;
  /** First line of the comment, if the item has one. */
  comment?: string;
  /** Has children, so it is shown as an expandable folder. */
  folder: boolean;
  /** Folder of mappings: can be exported. */
  exportable: boolean;
  depthClass: string;
  lines: number[];
}

@Component({
  selector: "wm-tree-view",
  templateUrl: "./tree-view.component.html",
  styleUrls: ["./tree-view.component.scss"],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false,
})
export class TreeViewComponent implements OnChanges, AfterViewChecked {
  @HostBinding("class") classes = "wmHolyGrailBody column";

  @Input()
  items?: Item[];

  @Input()
  activeItem?: Item;
  activeItemChanged = false;

  @Output()
  activeItemChange: EventEmitter<Item> = new EventEmitter();

  rootNode?: TreeNode;
  private rootItem: Item;

  treeItems!: TreeNode[];
  /** Nodes that are not inside a collapsed folder, in display order. */
  rows: TreeRow[] = [];
  private rowsByNode = new WeakMap<TreeNode, TreeRow>();
  private previousTree?: Tree;

  @ViewChild("childrenContainer")
  childrenContainer!: ElementRef;

  @ViewChildren("listChildren")
  listChildren!: QueryList<ElementRef>;

  constructor(
    private wiremockService: WiremockService,
    private messageService: MessageService
  ) {
    this.rootItem = new Root();
  }

  selectActiveItem(node: TreeNode) {
    if (node.value instanceof Folder) {
      node.collapsed = !node.collapsed;
      this.updateRows();
      return;
    }

    if (this.activeItem === node.value) {
      return;
    }
    this.activeItem = node.value;
    this.activeItemChange.emit(this.activeItem);
  }

  ngOnChanges(changes: SimpleChanges): void {
    // only when we actually change items. No need to change when activeItem changes because this would only
    // include expand and this is done by user.
    if (changes["items"] && this.items) {
      // First we sort items by group so that folders are shown first
      TreeHelper.sortItemsByFolderName(this.items);

      // We create a new Tree using our one root value always as basis
      this.rootNode = new TreeNode(this.rootItem, -1);
      const newTree = Tree.createFromNode(this.rootNode);

      // Insert all items into the new tree
      TreeHelper.insertIntoTree(newTree, this.items, this.rootNode);

      // Open folders based on old tree and active item.
      TreeHelper.openFolders(newTree, this.previousTree, this.activeItem);

      // We store tree for next item change
      this.previousTree = newTree;

      // We actually set a list of tree items to render top-down. Everything is Angular and CSS magic.
      this.treeItems = TreeHelper.sortTreeFoldersFirstAndMapToList(this.previousTree);
      this.updateRows();
      this.activeItemChanged = true;
    }
  }

  private updateRows() {
    this.rows = this.treeItems.filter(node => node !== this.rootNode && !node.isHidden()).map(node => this.toRow(node));
  }

  private toRow(node: TreeNode): TreeRow {
    let row = this.rowsByNode.get(node);
    if (!row) {
      row = {
        node,
        // prefix, because a folder path could equal a mapping id
        key: (node.value instanceof Folder ? "folder:" : "item:") + node.value.getId(),
        title: node.value.getTitle(),
        subtitle: node.value.getSubtitle(),
        comment: UtilService.firstLine(node.value.getComment?.()),
        folder: !node.isLeaf(),
        exportable: !node.isLeaf() && TreeViewComponent.firstLeaf(node).value instanceof StubMapping,
        depthClass: "depth-" + node.depth,
        lines: Array.from({ length: node.depth }, (_, i) => i),
      };
      this.rowsByNode.set(node, row);
    }
    return row;
  }

  /** Downloads the mappings of the folder and its sub folders. */
  exportFolder(row: TreeRow, event: Event) {
    // the click must not open or close the folder
    event.stopPropagation();
    const ids = TreeViewComponent.mappingsBelow(row.node).map(mapping => mapping.getId());
    this.wiremockService.downloadMappings(row.node.value.getId(), ids).subscribe({
      error: err => UtilService.showErrorMessage(this.messageService, err),
    });
  }

  /** A folder holds one kind of item, so its first leaf tells which. */
  private static firstLeaf(node: TreeNode): TreeNode {
    let current = node;
    while (current.hasChildren()) {
      current = current.children[0];
    }
    return current;
  }

  private static mappingsBelow(node: TreeNode): StubMapping[] {
    const result: StubMapping[] = [];
    const visit = (current: TreeNode) => {
      for (const child of current.children) {
        if (child.value instanceof StubMapping) {
          result.push(child.value);
        }
        visit(child);
      }
    };
    visit(node);
    return result;
  }

  ngAfterViewChecked(): void {
    if (this.activeItemChanged) {
      this.activeItemChanged = false;
      // only once after something changed.
      UtilService.scrollIntoView(this.childrenContainer, this.listChildren, this.activeItem);
    }
  }

  enableProxy(item: Item) {
    this.wiremockService.enableProxy(item.getId()).subscribe(
      () => {
        // do nothing
      },
      err => {
        UtilService.showErrorMessage(this.messageService, err);
      }
    );
  }

  disableProxy(item: Item) {
    this.wiremockService.disableProxy(item.getId()).subscribe(
      () => {
        // do nothing
      },
      err => {
        UtilService.showErrorMessage(this.messageService, err);
      }
    );
  }
}
