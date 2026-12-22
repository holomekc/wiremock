import { File } from "./file";

describe("File", () => {
  it("splits a name with folders", () => {
    const file = new File("some/folder/body.json");

    expect(file.getTitle()).toBe("body.json");
    expect(file.getFolderName()).toBe("some/folder");
    expect(file.extension).toBe("json");
  });

  it("has folders on a Windows server, and keeps the name the server knows", () => {
    const file = new File("some\\folder\\body.json");

    expect(file.getTitle()).toBe("body.json");
    expect(file.getFolderName()).toBe("some/folder");
    expect(file.getId()).toBe("some/folder/body.json");
    expect(file.name).toBe("some\\folder\\body.json");
    expect(file.getBodyFileName()).toBe("some\\folder\\body.json");
  });

  it("has no folder without a separator", () => {
    expect(new File("body").getFolderName()).toBeUndefined();
  });
});
