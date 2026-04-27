#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { meanBrightness } from '../lib/color-math.mjs';

export const DEFAULT_THRESHOLD = 15.0;

export function decideMode(lightColors, darkColors, threshold = DEFAULT_THRESHOLD) {
  const delta = Math.abs(meanBrightness(lightColors) - meanBrightness(darkColors));
  return delta >= threshold ? 'dual' : 'light-only';
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [,, lightJson, darkJson] = process.argv;
  if (!lightJson || !darkJson) {
    console.error('usage: detect-dark.mjs <light-colors.json> <dark-colors.json>');
    process.exit(2);
  }
  const light = JSON.parse(readFileSync(lightJson, 'utf8'));
  const dark = JSON.parse(readFileSync(darkJson, 'utf8'));
  const mode = decideMode(light, dark);
  process.stdout.write(mode);
  process.exit(0);
}
