import { File as WmFile } from "../../model/wiremock/file";

/** The path the server makes of a name: "/a//b", "./a/b" and "x\..\a\b" are all "a/b". It never leads out of the root. */
export const cleanPath = (name: string): string => {
  const parts: string[] = [];
  for (const part of name.trim().split(/[\\/]+/)) {
    if (part === "..") {
      parts.pop();
    } else if (part && part !== ".") {
      parts.push(part);
    }
  }
  return parts.join("/");
};

/** Windows and macOS ignore case, and macOS how an umlaut is composed. */
const onDisk = (path: string): string => path.normalize().toLowerCase();

/** The file with this name, or else the one that such a system takes for it. */
export const findFile = (files: WmFile[], name: string): WmFile | undefined => {
  const path = new WmFile(name).path;
  return files.find(file => file.path === path) ?? files.find(file => onDisk(file.path) === onDisk(path));
};
