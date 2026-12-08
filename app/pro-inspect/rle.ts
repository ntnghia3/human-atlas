export function encodeFaceRegionsRle(regions: Uint16Array | readonly number[]): number[] {
  const len = regions.length;
  if (len === 0) return [];
  const out: number[] = [];
  let current = regions[0] | 0;
  let count = 1;
  for (let i = 1; i < len; i++) {
    const code = regions[i] | 0;
    if (code === current) {
      count++;
    } else {
      out.push(current, count);
      current = code;
      count = 1;
    }
  }
  out.push(current, count);
  return out;
}

export function decodeFaceRegionsRle(rle: readonly number[], expectedTriangles?: number): Uint16Array {
  if (rle.length % 2 !== 0) {
    throw new Error(`Invalid faceRegionRle length (${rle.length}): expected even number of [code, count] entries.`);
  }
  let total = 0;
  for (let i = 0; i < rle.length; i += 2) {
    const code = rle[i];
    const count = rle[i + 1];
    if (!Number.isInteger(code) || code < 0 || code > 65535) {
      throw new Error(`Invalid regionCode at index ${i}: ${code}`);
    }
    if (!Number.isInteger(count) || count < 0) {
      throw new Error(`Invalid run-length count at index ${i + 1}: ${count}`);
    }
    total += count;
  }

  const targetLen = expectedTriangles !== undefined ? Math.max(0, expectedTriangles | 0) : total;
  const out = new Uint16Array(targetLen);
  let offset = 0;
  for (let i = 0; i < rle.length && offset < targetLen; i += 2) {
    const code = rle[i];
    const count = rle[i + 1];
    if (count === 0) continue;
    const end = Math.min(targetLen, offset + count);
    if (code !== 0) {
      out.fill(code, offset, end);
    }
    offset = end;
  }
  return out;
}
