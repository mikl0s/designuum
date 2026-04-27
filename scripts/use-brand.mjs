#!/usr/bin/env node
// Apply a brand's DESIGN.md to the current project:
//   - copies DESIGN.md + preview.html + preview-dark.html (if present) into cwd
//   - creates .claude/skills/design-system/SKILL.md
//   - writes .design.json
//
// Usage: node use-brand.mjs <brand> [--version X] [--project-dir .] [--force]

import { parseArgs } from 'node:util';
import { readFileSync, writeFileSync, copyFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { findBrand } from '../lib/registry.mjs';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    version:       { type: 'string' },
    'project-dir': { type: 'string' },
    force:         { type: 'boolean', default: false },
  },
});

const brand = positionals[0];
if (!brand) {
  console.error('usage: use-brand.mjs <brand> [--version X] [--project-dir .] [--force]');
  process.exit(2);
}

const projectDir = resolve(values['project-dir'] || process.cwd());
if (!existsSync(projectDir)) {
  console.error(`use-brand: project directory does not exist: ${projectDir}`);
  process.exit(2);
}

const entry = findBrand(brand, values.version);
if (!entry) {
  console.error(`use-brand: no run found for brand "${brand}"${values.version ? ` @ ${values.version}` : ''}`);
  console.error('           run /design-browse to see recorded brands.');
  process.exit(3);
}

const sourceDir = entry.output_dir;
if (!sourceDir || !existsSync(sourceDir)) {
  console.error(`use-brand: registry entry points at missing output_dir: ${sourceDir}`);
  process.exit(3);
}

const sourceDesign = join(sourceDir, 'DESIGN.md');
if (!existsSync(sourceDesign)) {
  console.error(`use-brand: registry entry has no DESIGN.md at ${sourceDesign}`);
  process.exit(3);
}

const designJsonPath = join(projectDir, '.design.json');
if (existsSync(designJsonPath) && !values.force) {
  const current = JSON.parse(readFileSync(designJsonPath, 'utf8'));
  console.error('use-brand: a design is already loaded:');
  console.error(`  design:  ${current.design}`);
  console.error(`  version: ${current.version}`);
  console.error(`  mode:    ${current.mode}`);
  console.error(`  source:  ${current.source_url}`);
  console.error('');
  console.error('Re-run with --force to replace, or choose a different project directory.');
  process.exit(4);
}

// 1. Copy DESIGN.md + previews
const copied = [];
copyFileSync(sourceDesign, join(projectDir, 'DESIGN.md'));
copied.push('DESIGN.md');
for (const previewName of ['preview.html', 'preview-dark.html']) {
  const src = join(sourceDir, previewName);
  if (existsSync(src)) {
    copyFileSync(src, join(projectDir, previewName));
    copied.push(previewName);
  }
}

// 2. Create .claude/skills/design-system/SKILL.md
const skillDir = join(projectDir, '.claude', 'skills', 'design-system');
mkdirSync(skillDir, { recursive: true });
const skillBody = `---
name: design-system
description: The design system for this project. Reference this whenever building UI, creating components, choosing colors, typography, or styling. Always follow the design tokens and guidelines specified here.
---

Read the file \`DESIGN.md\` in the project root. This is the authoritative design system for this project.

When building any UI component, page, or visual element:
1. Use ONLY the colors defined in Section 2
2. Follow the typography rules in Section 3
3. Match component patterns from Section 4
4. Respect the guardrails in Section 7
5. Use the Agent Prompt Guide in Section 9 as your primary reference

Never introduce colors, fonts, or border-radii not specified in DESIGN.md.
`;
const skillPath = join(skillDir, 'SKILL.md');
writeFileSync(skillPath, skillBody);

// 3. Write .design.json
const projectMeta = {
  design:        entry.brand,
  version:       entry.run_id,
  mode:          entry.mode,
  imported_at:   new Date().toISOString(),
  source_url:    entry.url,
  registry_path: sourceDir,
  dark_mode:     entry.dark_mode || null,
  title:         entry.title || '',
};
writeFileSync(designJsonPath, JSON.stringify(projectMeta, null, 2) + '\n');

// 4. Report
const report = {
  ok: true,
  brand: entry.brand,
  mode:  entry.mode,
  version: entry.run_id,
  project_dir: projectDir,
  source_dir: sourceDir,
  copied,
  skill: skillPath,
  project_meta: designJsonPath,
};
process.stdout.write(JSON.stringify(report, null, 2) + '\n');
