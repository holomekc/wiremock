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
import { UtilService } from "../../services/util.service";
import { WiremockService } from "../../services/wiremock.service";
import { MessageService } from "../message/message.service";
import { Tree } from "../../model/tree/tree";
import { Root } from "../../model/tree/root";
import { TreeNode } from "../../model/tree/tree-node";
import { Folder } from "../../model/tree/folder";
import { TreeHelper } from "./tree-helper";
import { Proxy } from "../../model/wiremock/proxy";
import { flagsOf, ItemFlags, ItemSummary, summaryOf } from "../../model/wiremock/item-summary";
import { RowCursor } from "../../ui/row-cursor";
import { StubMapping } from "../../model/wiremock/stub-mapping";

/** A visible line of the tree with everything the template needs, computed once per node. */
export interface TreeRow {
  node: TreeNode;
  /** Stable across reloads, so Angular keeps the DOM of unchanged rows. */
  key: string;
  /** Name of a folder. Folders that only contain one folder share a row: "com/example". */
  title: string;
  /** Has children, so it is shown as an expandable folder. */
  folder: boolean;
  /** Folder of mappings: can be exported. */
  exportable: boolean;
  /** Items in the folder and its sub folders. */
  count: number;
  summary?: ItemSummary;
  flags?: ItemFlags;
  level: number;
  depthClass: string;
}

@Component({
  selector: "wm-tree-view",
  templateUrl: "./tree-view.component.html",
  styleUrls: ["./tree-view.component.scss"],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false,
})
export class TreeViewComponent implements OnChanges, AfterViewChecked {
  @Input()
  items?: Item[];

  @Input()
  activeItem?: Item;
  activeItemChanged = false;

  @Output()
  activeItemChange: EventEmitter<Item> = new EventEmitter();

  /** The user chose an item, also if it is the active one already. */
  @Output()
  itemOpen: EventEmitter<Item> = new EventEmitter();

  readonly cursor = new RowCursor();

  rootNode?: TreeNode;
  private rootItem: Item;

  treeItems!: TreeNode[];
  /** Nodes that are not inside a collapsed folder, in display order. */
  rows: TreeRow[] = [];
  private rowsByNode = new WeakMap<TreeNode, TreeRow>();
  private counts = new Map<TreeNode, number>();
  private previousTree?: Tree;

  @ViewChild("childrenContainer")
  childrenContainer!: ElementRef;

  @ViewChildren("listChildren")
  listChildren!: QueryList<ElementRef>;

  private readonly changeDetector = inject(ChangeDetectorRef);

  constructor(
    private wiremockService: WiremockService,
    private messageService: MessageService
  ) {
    this.rootItem = new Root();
  }

  selectActiveItem(node: TreeNode) {
    if (node.value instanceof Folder) {
      this.setCollapsed(node, !node.collapsed);
      return;
    }

    this.itemOpen.emit(node.value);
    if (this.activeItem === node.value) {
      return;
    }
    this.activeItem = node.value;
    this.activeItemChange.emit(this.activeItem);
  }

  /** Closes or opens the folder and the folders that share its row. They stay open if they get rows of their own. */
  private setCollapsed(node: TreeNode, collapsed: boolean) {
    node.collapsed = collapsed;
    for (let parent = node.parent; parent && TreeViewComponent.onlyFolderIn(parent); parent = parent.parent) {
      if (parent !== this.rootNode) {
        parent.collapsed = collapsed;
      }
    }
    this.updateRows();
  }

  onKeydown(event: KeyboardEvent, row: TreeRow, index: number) {
    // not for the buttons in the row
    if (event.target !== event.currentTarget || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    const target = this.targetOf(event.key, row, index);
    if (target === undefined) {
      return;
    }
    event.preventDefault();
    this.cursor.key = this.rows[target].key;
    this.listChildren.get(target)?.nativeElement.focus();
  }

  /** Index of the row that gets the focus. Undefined if the key means nothing here. */
  private targetOf(key: string, row: TreeRow, index: number): number | undefined {
    const node = row.node;
    switch (key) {
      case "Enter":
      case " ":
        this.selectActiveItem(node);
        return index;
      case "ArrowRight":
        if (row.folder && node.collapsed) {
          this.setCollapsed(node, false);
          return index;
        }
        return row.folder ? index + 1 : index;
      case "ArrowLeft":
        if (row.folder && !node.collapsed) {
          this.setCollapsed(node, true);
          return index;
        }
        return this.parentIndex(index);
      default:
        return this.cursor.move(
          this.rows.map(r => r.key),
          key
        );
    }
  }

  private parentIndex(index: number): number {
    for (let i = index - 1; i >= 0; i--) {
      if (this.rows[i].level < this.rows[index].level) {
        return i;
      }
    }
    return index;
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
      this.counts = TreeViewComponent.countItems(this.treeItems);
      this.updateRows();
      this.activeItemChanged = true;
    }
    if (changes["activeItem"] && this.activeItem) {
      this.cursor.key = TreeViewComponent.keyOf(this.activeItem);
      this.syncCursor();
    }
  }

  private updateRows() {
    const rows: TreeRow[] = [];
    const visit = (parent: TreeNode, level: number) => {
      for (const child of parent.children) {
        const names = [child.value];
        let node = child;
        while (TreeViewComponent.onlyFolderIn(node)) {
          node = node.children[0];
          names.push(node.value);
        }
        rows.push(this.toRow(node, names, level));
        if (!node.collapsed) {
          visit(node, level + 1);
        }
      }
    };
    if (this.rootNode) {
      visit(this.rootNode, 0);
    }
    this.rows = rows;
    this.syncCursor();
  }

  private syncCursor() {
    this.cursor.sync(
      this.rows.map(row => row.key),
      this.activeItem && TreeViewComponent.keyOf(this.activeItem)
    );
  }

  private toRow(node: TreeNode, names: Item[], level: number): TreeRow {
    let row = this.rowsByNode.get(node);
    if (!row) {
      const folder = !node.isLeaf();
      row = {
        node,
        key: TreeViewComponent.keyOf(node.value),
        title: folder ? names.map(name => name.getTitle()).join("/") : "",
        folder,
        exportable: folder && TreeViewComponent.firstLeaf(node).value instanceof StubMapping,
        count: this.counts.get(node) ?? 0,
        summary: folder ? undefined : summaryOf(node.value),
        flags: folder ? undefined : flagsOf(node.value),
        level,
        depthClass: "depth-" + level,
      };
      this.rowsByNode.set(node, row);
    }
    return row;
  }

  private static keyOf(item: Item): string {
    // prefix, because a folder path could equal a mapping id
    return (item instanceof Folder ? "folder:" : "item:") + item.getId();
  }

  private static onlyFolderIn(node: TreeNode): boolean {
    return node.children.length === 1 && node.children[0].value instanceof Folder;
  }

  /** Items below each node. The nodes are in display order, so from the end every child comes before its parent. */
  private static countItems(nodes: TreeNode[]): Map<TreeNode, number> {
    const counts = new Map<TreeNode, number>();
    for (let i = nodes.length - 1; i >= 0; i--) {
      const node = nodes[i];
      const count = node.value instanceof Folder ? (counts.get(node) ?? 0) : 1;
      if (node.parent) {
        counts.set(node.parent, (counts.get(node.parent) ?? 0) + count);
      }
    }
    return counts;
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
