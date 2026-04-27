#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { readRegistry } from '../lib/registry.mjs';

const { values } = parseArgs({
  options: {
    brand:  { type: 'string' },
    mode:   { type: 'string' },
    format: { type: 'string', default: 'table' },
    limit:  { type: 'string' },
  },
});

let entries = readRegistry();
if (values.brand) entries = entries.filter((e) => (e.brand || '').includes(values.brand));
if (values.mode)  entries = entries.filter((e) => e.mode === values.mode);

entries.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));

if (values.limit) entries = entries.slice(0, Number(values.limit));

if (values.format === 'json') {
  console.log(JSON.stringify(entries, null, 2));
  process.exit(0);
}

if (entries.length === 0) {
  console.log('No design runs recorded yet. Run /design <url> to create one.');
  process.exit(0);
}

function formatDuration(ms) {
  if (!ms) return '';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rs = s % 60;
  if (m < 60) return rs ? `${m}m${rs}s` : `${m}m`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  return rm ? `${h}h${rm}m` : `${h}h`;
}

const rows = entries.map((e) => ({
  when:    (e.timestamp || '').slice(0, 16).replace('T', ' '),
  mode:    e.mode || '',
  brand:   e.brand || '',
  pages:   String(e.pages || ''),
  dark:    e.dark_mode || '',
  dur:     formatDuration(e.duration_ms),
  output:  e.output_dir || '',
}));

const cols = ['when', 'mode', 'brand', 'pages', 'dark', 'dur', 'output'];
const widths = Object.fromEntries(cols.map((c) => [
  c, Math.max(c.length, ...rows.map((r) => (r[c] || '').length)),
]));

function pad(s, n) { return (s || '').padEnd(n, ' '); }

const header = cols.map((c) => pad(c.toUpperCase(), widths[c])).join('  ');
const sep    = cols.map((c) => '─'.repeat(widths[c])).join('  ');
console.log(header);
console.log(sep);
for (const r of rows) console.log(cols.map((c) => pad(r[c], widths[c])).join('  '));
console.log('');
console.log(`${entries.length} run(s).  Registry: ~/.design/registry.jsonl`);
