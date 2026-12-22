import { Tree } from "./tree";
import { TreeNode } from "./tree-node";
import { Folder } from "./folder";
import { TreeTestItem } from "../../components/tree-view/tree-test-items";

describe("Tree", () => {
  let root: TreeNode;
  let tree: Tree;

  beforeEach(() => {
    root = new TreeNode(new Folder("root", "root"), -1);
    tree = Tree.createFromNode(root);
  });

  it("finds the root and nodes inserted by node or by parent id", () => {
    const folder = tree.insertByNode(root, new Folder("a", "a"));
    const item = tree.insert("a", new TreeTestItem("item-1"))!;

    expect(tree.find("root")).toBe(root);
    expect(tree.find("a")).toBe(folder);
    expect(tree.find("item-1")).toBe(item);
    expect(item.parent).toBe(folder);
    expect(item.depth).toBe(1);
    expect(tree.find("unknown")).toBeUndefined();
    expect(tree.insert("unknown", new TreeTestItem("item-2"))).toBeUndefined();
  });

  it("finds nodes that were already attached when the tree was created", () => {
    const existingRoot = new TreeNode(new Folder("r", "r"), -1);
    const child = new TreeNode(new Folder("c", "c"), 0, existingRoot);
    existingRoot.children.push(child);
    const grandChild = new TreeNode(new TreeTestItem("g"), 1, child);
    child.children.push(grandChild);

    const existingTree = Tree.createFromNode(existingRoot);

    expect(existingTree.find("c")).toBe(child);
    expect(existingTree.find("g")).toBe(grandChild);
  });

  it("keeps the first node when an id is inserted twice", () => {
    const first = tree.insertByNode(root, new Folder("dup", "first"));
    tree.insertByNode(root, new TreeTestItem("dup"));

    expect(tree.find("dup")).toBe(first);
  });

  it("removes a node and its descendants", () => {
    tree.insertByNode(root, new Folder("a", "a"));
    tree.insert("a", new TreeTestItem("item-1"));
    tree.insertByNode(root, new TreeTestItem("item-2"));

    expect(tree.remove("a")).toBeTrue();

    expect(tree.find("a")).toBeUndefined();
    expect(tree.find("item-1")).toBeUndefined();
    expect(tree.find("item-2")).toBeDefined();
    expect(root.children.map(c => c.value.getId())).toEqual(["item-2"]);
    expect(tree.remove("a")).toBeFalse();
    expect(tree.remove("root")).toBeFalse();
  });

  it("finds nodes without walking the tree", () => {
    for (let i = 0; i < 10; i++) {
      tree.insertByNode(root, new TreeTestItem("item-" + i));
    }
    const traversal = spyOn(tree, "preOrderTraversal").and.callThrough();

    expect(tree.find("item-9")).toBeDefined();
    expect(tree.insert("item-9", new TreeTestItem("child"))).toBeDefined();

    expect(traversal).not.toHaveBeenCalled();
  });
});
