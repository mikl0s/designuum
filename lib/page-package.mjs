import { writeFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export function packageFiles() {
  return ['meta.json', 'html.html', 'computed.json', 'variables.json', 'screenshot.png', 'dominant-colors.json', 'effects.json'];
}

export function writePackage(dir, { meta, html, computed, variables, screenshotPng, dominantColors, effects }) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'meta.json'), JSON.stringify(meta, null, 2));
  writeFileSync(join(dir, 'html.html'), html);
  writeFileSync(join(dir, 'computed.json'), JSON.stringify(computed));
  writeFileSync(join(dir, 'variables.json'), JSON.stringify(variables, null, 2));
  writeFileSync(join(dir, 'screenshot.png'), screenshotPng);
  if (dominantColors !== undefined) {
    writeFileSync(join(dir, 'dominant-colors.json'), JSON.stringify(dominantColors));
  }
  if (effects !== undefined) {
    writeFileSync(join(dir, 'effects.json'), JSON.stringify(effects, null, 2));
  }
}

export function readPackage(dir) {
  const pkg = {
    meta: JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8')),
    html: readFileSync(join(dir, 'html.html'), 'utf8'),
    computed: JSON.parse(readFileSync(join(dir, 'computed.json'), 'utf8')),
    variables: JSON.parse(readFileSync(join(dir, 'variables.json'), 'utf8')),
    screenshotPath: join(dir, 'screenshot.png'),
  };
  const dcPath = join(dir, 'dominant-colors.json');
  if (existsSync(dcPath)) {
    pkg.dominantColors = JSON.parse(readFileSync(dcPath, 'utf8'));
  }
  const fxPath = join(dir, 'effects.json');
  if (existsSync(fxPath)) {
    pkg.effects = JSON.parse(readFileSync(fxPath, 'utf8'));
  }
  const errorPath = join(dir, 'error.json');
  if (existsSync(errorPath)) {
    pkg.error = JSON.parse(readFileSync(errorPath, 'utf8'));
  }
  return pkg;
}

export function writePackageError(dir, error) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'error.json'), JSON.stringify(error, null, 2));
}
