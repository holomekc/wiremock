import { File as WmFile } from "../../model/wiremock/file";
import { cleanPath, findFile } from "./file-path";

describe("cleanPath", () => {
  for (const [name, path] of [
    ["a/b.txt", "a/b.txt"],
    [" /a//b.txt ", "a/b.txt"],
    ["./a/./b.txt", "a/b.txt"],
    ["\\a\\b.txt", "a/b.txt"],
    ["x/../a/b.txt", "a/b.txt"],
    ["../../a.txt", "a.txt"],
    ["..a/b..txt", "..a/b..txt"],
    ["./", ""],
  ]) {
    it(`makes "${path}" of "${name}"`, () => expect(cleanPath(name)).toBe(path));
  }
});

describe("findFile", () => {
  const files = ["dir\\A.txt", "dir/a.txt", "B.txt", "\u00fc.txt"].map(name => new WmFile(name));
  const find = (name: string) => findFile(files, name)?.name;

  it("prefers the exact name", () => {
    expect(find("dir/a.txt")).toBe("dir/a.txt");
    expect(find("dir/A.txt")).toBe("dir\\A.txt");
  });

  it("finds a name that is the same on some systems", () => {
    expect(find("b.TXT")).toBe("B.txt");
    expect(find("u\u0308.txt")).toBe("\u00fc.txt");
    expect(find("c.txt")).toBeUndefined();
  });
});
