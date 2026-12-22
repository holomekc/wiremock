import { qrCode, qrPath } from "./qr-code";

const rows = (modules: boolean[][]): string[] => modules.map(row => row.map(dark => (dark ? "#" : ".")).join(""));

describe("qrCode", () => {
  it("has the size of the smallest version that fits", () => {
    // capacity in bytes with error correction M: version 1 = 14, 2 = 26, 7 = 122
    expect(qrCode("a".repeat(14)).length).toBe(21);
    expect(qrCode("a".repeat(15)).length).toBe(25);
    expect(qrCode("a".repeat(122)).length).toBe(45);
    expect(qrCode("a".repeat(123)).length).toBe(49);
  });

  it("refuses text that is too long", () => {
    expect(() => qrCode("a".repeat(5000))).toThrowError(/too long/);
  });

  // The expected values were checked with the decoders of OpenCV
  it("draws a small code", () => {
    expect(rows(qrCode("WireMock"))).toEqual([
      "#######.#..##.#######",
      "#.....#.#.#.#.#.....#",
      "#.###.#..#.#..#.###.#",
      "#.###.#.##.#..#.###.#",
      "#.###.#...#...#.###.#",
      "#.....#.......#.....#",
      "#######.#.#.#.#######",
      "........##...........",
      "#.##.###......#..#.##",
      "##..##...#..#.###...#",
      ".#..###.###.##.#...##",
      ".##.##...##.##.#.#..#",
      "..###.##...#...#.#.#.",
      "........##...#..##.##",
      "#######.#.#..####.#..",
      "#.....#.##.####.###..",
      "#.###.#....#..#####..",
      "#.###.#.#.#..#...#.#.",
      "#.###.#.#..#.#...##..",
      "#.....#....##.##....#",
      "#######.#####..#.....",
    ]);
  });

  it("draws codes with several blocks, alignment patterns and version bits", () => {
    const hash = (text: string) =>
      qrCode(text)
        .flat()
        .reduce((sum, dark) => (sum * 31 + (dark ? 1 : 0)) | 0, 7);
    expect(hash("a".repeat(122))).toBe(-1469541148);
    expect(hash("a".repeat(300))).toBe(318120444);
  });

  it("draws one square per dark module", () => {
    expect(
      qrPath([
        [true, false],
        [false, true],
      ])
    ).toBe("M0 0h1v1h-1zM1 1h1v1h-1z");
  });
});
