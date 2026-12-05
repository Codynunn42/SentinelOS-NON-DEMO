#!/usr/bin/env node
/**
 * lint.js — syntax-check all owned JavaScript source files using `node --check`.
 *
 * Covers apps/ and scripts/ (the repository's authored JS).
 * No external dependencies; runs on Node >=20.
 *
 * Exit 0  — all files parsed without errors.
 * Exit 1  — one or more files contain syntax errors (details printed to stderr).
 */

'use strict';

const { spawnSync } = require('node:child_process');
const { readdirSync, statSync } = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SCAN_DIRS = ['apps', 'scripts'];
const IGNORE_DIRS = new Set(['node_modules', '.git', 'public', 'coverage']);

function collectJs(dir) {
  const results = [];
  for (const entry of readdirSync(dir)) {
    if (IGNORE_DIRS.has(entry)) continue;
    const full = path.join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      results.push(...collectJs(full));
    } else if (entry.endsWith('.js') && !entry.endsWith('.min.js')) {
      results.push(full);
    }
  }
  return results;
}

const files = SCAN_DIRS.flatMap(d => collectJs(path.join(ROOT, d)));

if (files.length === 0) {
  console.error('lint: no .js files found under', SCAN_DIRS.join(', '));
  process.exit(1);
}

let failed = 0;
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.status !== 0) {
    process.stderr.write(result.stderr || `${file}: syntax error\n`);
    failed++;
  }
}

if (failed > 0) {
  console.error(`\nlint: ${failed} of ${files.length} file(s) failed syntax check.`);
  process.exit(1);
} else {
  console.log(`lint: ${files.length} file(s) OK`);
}
