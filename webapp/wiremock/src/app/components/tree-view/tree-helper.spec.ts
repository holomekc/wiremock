import { Tree } from "../../model/tree/tree";
import { TreeNode } from "../../model/tree/tree-node";
import { Folder } from "../../model/tree/folder";
import { Root } from "../../model/tree/root";
import { Item } from "../../model/wiremock/item";
import { TreeHelper } from "./tree-helper";
import { createNestedItems, TreeTestItem } from "./tree-test-items";

const buildTree = (items: Item[], oldTree?: Tree, activeItem?: Item): { tree: Tree; list: TreeNode[] } => {
  TreeHelper.sortItemsByFolderName(items);
  const rootNode = new TreeNode(new Root(), -1);
  const tree = Tree.createFromNode(rootNode);
  TreeHelper.insertIntoTree(tree, items, rootNode);
  TreeHelper.openFolders(tree, oldTree, activeItem);
  return { tree, list: TreeHelper.sortTreeFoldersFirstAndMapToList(tree) };
};

describe("TreeHelper", () => {
  it("builds nested folders, folders first, all collapsed", () => {
    const items = [
      new TreeTestItem("root-item"),
      new TreeTestItem("b-item", "/b"),
      new TreeTestItem("ax-item", "/a/x"),
      new TreeTestItem("a-item", "/a"),
    ];

    const { list } = buildTree(items);

    expect(list.slice(1).map(n => `${n.depth}:${n.value.getId()}`)).toEqual([
      "0:a",
      "1:a/x",
      "2:ax-item",
      "1:a-item",
      "0:b",
      "1:b-item",
      "0:root-item",
    ]);
    const folders = list.filter(n => n.value instanceof Folder);
    expect(folders.map(n => n.value.getTitle())).toEqual(["a", "x", "b"]);
    expect(folders.every(n => n.collapsed)).toBeTrue();
  });

  it("reopens folders of the old tree and the folders of the active item", () => {
    const items = createNestedItems(400);
    const old = buildTree(items).tree;
    old.find("team-1")!.collapsed = false;
    old.find("team-1/service-2")!.collapsed = false;

    const active = items.find(i => i.getFolderName() === "/team-3/service-0/v4")!;
    const { tree, list } = buildTree([...items], old, active);

    const open = list.filter(n => n.value instanceof Folder && !n.collapsed).map(n => n.value.getId());
    expect(open.sort()).toEqual(["team-1", "team-1/service-2", "team-3", "team-3/service-0", "team-3/service-0/v4"]);
    expect(tree.find(active.getId())!.isHidden()).toBeFalse();
  });

  it("does not search the new tree for every node", () => {
    const items = createNestedItems(400);
    const old = buildTree(items).tree;
    const rootNode = new TreeNode(new Root(), -1);
    const tree = Tree.createFromNode(rootNode);
    TreeHelper.insertIntoTree(tree, [...items], rootNode);
    const traversal = spyOn(tree, "preOrderTraversal").and.callThrough();

    TreeHelper.openFolders(tree, old, items[0]);

    expect(traversal).not.toHaveBeenCalled();
  });

  it("builds a tree of 20000 mappings in 200 nested folders in linear time", () => {
    // The quadratic implementation needed about 2 s for 4000 and far beyond a minute for 20000 mappings.
    const items = createNestedItems(20000);
    const start = performance.now();

    const first = buildTree(items);
    buildTree([...items], first.tree, items[19999]);

    expect(performance.now() - start).toBeLessThan(3000);
  });
});
