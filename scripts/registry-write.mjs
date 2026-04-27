#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { writeMeta, appendRegistry } from '../lib/registry.mjs';

const { values } = parseArgs({
  options: {
    'output-dir':  { type: 'string' },
    url:           { type: 'string' },
    brand:         { type: 'string' },
    mode:          { type: 'string' },
    'run-id':      { type: 'string' },
    'dark-mode':   { type: 'string' },
    pages:         { type: 'string' },
    'duration-ms': { type: 'string' },
    title:         { type: 'string' },
  },
});

const required = ['output-dir', 'url', 'mode', 'run-id'];
for (const k of required) {
  if (!values[k]) {
    console.error(`registry-write: missing required --${k}`);
    console.error('usage: registry-write.mjs --output-dir X --url Y --mode ensemble|lite --run-id Z [--brand X --pages N --duration-ms N --dark-mode light-only|dual --title T]');
    process.exit(2);
  }
}

if (values.mode !== 'ensemble' && values.mode !== 'lite') {
  console.error(`registry-write: --mode must be "ensemble" or "lite", got "${values.mode}"`);
  process.exit(2);
}

let brand = values.brand;
if (!brand) {
  try { brand = new URL(values.url).hostname.replace(/^www\./, '').toLowerCase(); }
  catch { brand = 'unknown'; }
}

const meta = {
  run_id: values['run-id'],
  mode: values.mode,
  url: values.url,
  brand,
  title: values.title || '',
  output_dir: values['output-dir'],
  dark_mode: values['dark-mode'] || 'light-only',
  pages: Number(values.pages || 0),
  duration_ms: Number(values['duration-ms'] || 0),
  timestamp: new Date().toISOString(),
};

writeMeta(values['output-dir'], meta);
appendRegistry(meta);
process.stdout.write(JSON.stringify(meta) + '\n');
