import { converter, differenceCiede2000, parse } from 'culori';

const toLab = converter('lab');
const diff = differenceCiede2000();

export function hexToLab(hex) {
  const parsed = parse(hex);
  if (!parsed) throw new Error(`invalid hex: ${hex}`);
  const lab = toLab(parsed);
  return { l: lab.l, a: lab.a, b: lab.b };
}

export function deltaE(hexA, hexB) {
  return diff(parse(hexA), parse(hexB));
}

export function dedupColors(colors, threshold = 2.0) {
  const buckets = [];
  for (const c of colors) {
    const match = buckets.find((b) => deltaE(b.hex, c.hex) < threshold);
    if (match) {
      match.usage_count += c.usage_count;
    } else {
      buckets.push({ ...c });
    }
  }
  return buckets;
}

export function meanBrightness(colorsWithCount) {
  let totalL = 0;
  let totalN = 0;
  for (const { hex, count } of colorsWithCount) {
    const { l } = hexToLab(hex);
    totalL += l * count;
    totalN += count;
  }
  return totalN === 0 ? 0 : totalL / totalN;
}
