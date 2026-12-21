import { TreeNode } from "./tree-node";
import { Item } from "../wiremock/item";

export class Tree {
  private root: TreeNode;

  /**
   * Nodes by item id, so find does not need to walk the tree. Ids are expected to be unique; if not, the first
   * indexed node wins.
   */
  private nodesById = new Map<string, TreeNode>();

  private constructor(node: TreeNode) {
    this.root = node;
    this.index(node);
  }

  public static createFromItem(value: Item) {
    return new Tree(new TreeNode(value, -1));
  }

  public static createFromNode(node: TreeNode) {
    node.depth = -1;
    return new Tree(node);
  }

  *preOrderTraversal(node: TreeNode = this.root): IterableIterator<TreeNode> {
    yield node;
    if (node.children.length) {
      for (const child of node.children) {
        yield* this.preOrderTraversal(child);
      }
    }
  }

  *postOrderTraversal(node = this.root): IterableIterator<TreeNode> {
    if (node.children.length) {
      for (const child of node.children) {
        yield* this.postOrderTraversal(child);
      }
    }
    yield node;
  }

  insert(parentId: string, value: Item): TreeNode | undefined {
    const parent = this.find(parentId);
    return parent ? this.insertByNode(parent, value) : undefined;
  }

  insertByNode(parent: TreeNode, value: Item): TreeNode {
    const newNode = new TreeNode(value, parent.depth + 1, parent);
    parent.children.push(newNode);
    this.indexNode(newNode);
    return newNode;
  }

  remove(id: string): boolean {
    const parent = this.find(id)?.parent;
    if (!parent) {
      return false;
    }
    const removed = parent.children.filter(c => c.value.getId() === id);
    parent.children = parent.children.filter(c => c.value.getId() !== id);
    removed.forEach(node => this.unindex(node));
    return true;
  }

  find(id: string): TreeNode | undefined {
    return this.nodesById.get(id);
  }

  private index(node: TreeNode) {
    for (const n of this.preOrderTraversal(node)) {
      this.indexNode(n);
    }
  }

  private indexNode(node: TreeNode) {
    const id = node.value.getId();
    if (!this.nodesById.has(id)) {
      this.nodesById.set(id, node);
    }
  }

  private unindex(node: TreeNode) {
    for (const n of this.preOrderTraversal(node)) {
      const id = n.value.getId();
      if (this.nodesById.get(id) === n) {
        this.nodesById.delete(id);
      }
    }
  }
}
