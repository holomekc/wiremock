/**
 * QR code (ISO/IEC 18004) for the otpauth link: byte mode, error correction M, versions 1 to 20. Written here because
 * the secret must not go to an online service and a library for one picture is not worth it.
 */

// Index = version. Error correction bytes per block and number of blocks for level M.
const ECC_BYTES = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26];
const BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16];
const MAX_VERSION = BLOCKS.length - 1;

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  x => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** @return rows of modules, true is dark; without the quiet zone */
export const qrCode = (text: string): boolean[][] => {
  const bytes = [...new TextEncoder().encode(text)];
  let version = 1;
  while (version <= MAX_VERSION && 4 + countBits(version) + bytes.length * 8 > dataBytes(version) * 8) {
    version++;
  }
  if (version > MAX_VERSION) {
    throw new Error("The text is too long for a QR code");
  }

  const size = 17 + 4 * version;
  const modules = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const reserved = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const set = (x: number, y: number, dark: boolean) => {
    modules[y][x] = dark;
    reserved[y][x] = true;
  };

  drawPatterns(version, size, set);
  drawFormat(0, size, set);
  drawData(withErrorCorrection(encode(bytes, version), version), modules, reserved);

  const candidates = MASKS.map((isMasked, mask) => {
    const candidate = modules.map((row, y) => row.map((dark, x) => (reserved[y][x] ? dark : dark !== isMasked(x, y))));
    drawFormat(mask, size, (x, y, dark) => (candidate[y][x] = dark));
    return { candidate, penalty: penaltyOf(candidate) };
  });
  return candidates.reduce((best, next) => (next.penalty < best.penalty ? next : best)).candidate;
};

/** SVG path with one square of size 1 per dark module */
export const qrPath = (modules: boolean[][]): string =>
  modules.map((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : "")).join("")).join("");

const countBits = (version: number): number => (version < 10 ? 8 : 16);

const alignmentPositions = (version: number): number[] => {
  if (version === 1) {
    return [];
  }
  const count = Math.floor(version / 7) + 2;
  const step = Math.floor((version * 8 + count * 3 + 5) / (count * 4 - 4)) * 2;
  const last = 17 + 4 * version - 7;
  return [6, ...Array.from({ length: count - 1 }, (_, i) => last - (count - 2 - i) * step)];
};

/** Bytes for data and error correction: all modules without the patterns */
const totalBytes = (version: number): number => {
  let modules = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const count = Math.floor(version / 7) + 2;
    modules -= (25 * count - 10) * count - 55;
  }
  if (version >= 7) {
    modules -= 36;
  }
  return Math.floor(modules / 8);
};

const dataBytes = (version: number): number => totalBytes(version) - ECC_BYTES[version] * BLOCKS[version];

const encode = (bytes: number[], version: number): number[] => {
  const bits: number[] = [];
  const append = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) {
      bits.push((value >>> i) & 1);
    }
  };
  append(0b0100, 4);
  append(bytes.length, countBits(version));
  bytes.forEach(byte => append(byte, 8));

  const capacity = dataBytes(version);
  append(0, Math.min(4, capacity * 8 - bits.length));
  append(0, (8 - (bits.length % 8)) % 8);

  const result: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    result.push(parseInt(bits.slice(i, i + 8).join(""), 2));
  }
  for (let pad = 0xec; result.length < capacity; pad ^= 0xec ^ 0x11) {
    result.push(pad);
  }
  return result;
};

/** Splits the data into blocks, adds Reed-Solomon bytes and interleaves everything. */
const withErrorCorrection = (data: number[], version: number): number[] => {
  const total = totalBytes(version);
  const count = BLOCKS[version];
  const eccLength = ECC_BYTES[version];
  const shortBlocks = count - (total % count);
  const shortLength = Math.floor(total / count) - eccLength;

  const generator = generatorOf(eccLength);
  const blocks: number[][] = [];
  const eccs: number[][] = [];
  let start = 0;
  for (let i = 0; i < count; i++) {
    const end = start + shortLength + (i < shortBlocks ? 0 : 1);
    blocks.push(data.slice(start, end));
    eccs.push(remainder(data.slice(start, end), generator));
    start = end;
  }
  return [...interleave(blocks), ...interleave(eccs)];
};

const interleave = (blocks: number[][]): number[] => {
  const longest = Math.max(...blocks.map(block => block.length));
  return Array.from({ length: longest }, (_, i) => blocks.filter(b => i < b.length).map(b => b[i])).flat();
};

/** Product in GF(2^8) with the polynomial 0x11d */
const multiply = (a: number, b: number): number => {
  let product = 0;
  for (let i = 7; i >= 0; i--) {
    product = (product << 1) ^ ((product >>> 7) * 0x11d);
    product ^= ((b >>> i) & 1) * a;
  }
  return product;
};

const generatorOf = (degree: number): number[] => {
  const result = new Array<number>(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      result[j] = multiply(result[j], root) ^ (result[j + 1] ?? 0);
    }
    root = multiply(root, 2);
  }
  return result;
};

const remainder = (data: number[], generator: number[]): number[] => {
  const result = new Array<number>(generator.length).fill(0);
  for (const byte of data) {
    const factor = byte ^ result.shift()!;
    result.push(0);
    generator.forEach((coefficient, i) => (result[i] ^= multiply(coefficient, factor)));
  }
  return result;
};

type SetModule = (x: number, y: number, dark: boolean) => void;

const drawPatterns = (version: number, size: number, set: SetModule) => {
  for (let i = 0; i < size; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }

  for (const [centerX, centerY] of [
    [3, 3],
    [size - 4, 3],
    [3, size - 4],
  ]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = centerX + dx;
        const y = centerY + dy;
        const distance = Math.max(Math.abs(dx), Math.abs(dy));
        if (x >= 0 && x < size && y >= 0 && y < size) {
          set(x, y, distance !== 2 && distance !== 4);
        }
      }
    }
  }

  const positions = alignmentPositions(version);
  const last = positions.length - 1;
  positions.forEach((centerX, i) =>
    positions.forEach((centerY, j) => {
      const onFinder = (i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0);
      for (let dy = -2; !onFinder && dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          set(centerX + dx, centerY + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    })
  );

  if (version >= 7) {
    const bits = (version << 12) | bch(version, 12, 0x1f25);
    for (let i = 0; i < 18; i++) {
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      set(a, b, bit(bits, i));
      set(b, a, bit(bits, i));
    }
  }
};

/** Error correction level (M = 00) and mask, twice */
const drawFormat = (mask: number, size: number, set: SetModule) => {
  const bits = ((mask << 10) | bch(mask, 10, 0x537)) ^ 0x5412;
  for (let i = 0; i < 15; i++) {
    const dark = bit(bits, i);
    if (i < 8) {
      set(8, i < 6 ? i : i + 1, dark);
      set(size - 1 - i, 8, dark);
    } else {
      set(i === 8 ? 7 : 14 - i, 8, dark);
      set(8, size - 15 + i, dark);
    }
  }
  set(8, size - 8, true);
};

const bit = (value: number, index: number): boolean => ((value >>> index) & 1) === 1;

const bch = (value: number, length: number, polynomial: number): number => {
  let result = value;
  for (let i = 0; i < length; i++) {
    result = (result << 1) ^ ((result >>> (length - 1)) * polynomial);
  }
  return result;
};

/** Two columns at a time from the right, up and down in turns */
const drawData = (data: number[], modules: boolean[][], reserved: boolean[][]) => {
  const size = modules.length;
  let index = 0;
  let upwards = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) {
      right = 5; // column of the timing pattern
    }
    for (let i = 0; i < size; i++) {
      const y = upwards ? size - 1 - i : i;
      for (const x of [right, right - 1]) {
        if (!reserved[y][x] && index < data.length * 8) {
          modules[y][x] = bit(data[index >>> 3], 7 - (index & 7));
          index++;
        }
      }
    }
    upwards = !upwards;
  }
};

/** The mask with the lowest penalty is the easiest to scan. */
const penaltyOf = (modules: boolean[][]): number => {
  const size = modules.length;
  let penalty = 0;

  const columns = modules.map((_, x) => modules.map(row => row[x]));
  for (const line of [...modules, ...columns]) {
    const text = line.map(dark => (dark ? "1" : "0")).join("");
    for (const run of text.match(/0{5,}|1{5,}/g) ?? []) {
      penalty += run.length - 2;
    }
    // looks like a finder pattern
    penalty += 40 * (text.match(/(?=00001011101|10111010000)/g) ?? []).length;
  }

  let dark = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      dark += modules[y][x] ? 1 : 0;
      if (x > 0 && y > 0) {
        const square = [modules[y][x - 1], modules[y - 1][x], modules[y - 1][x - 1]];
        penalty += square.every(other => other === modules[y][x]) ? 3 : 0;
      }
    }
  }
  return penalty + 10 * Math.floor(Math.abs((dark * 20) / (size * size) - 10));
};
