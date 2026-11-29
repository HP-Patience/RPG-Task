#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const app = fs.readFileSync(path.join(ROOT, 'public', 'js', 'app.js'), 'utf8');

const checks = [
  ['quick-add host markup', /id="quick-add-app"/.test(html) && /id="quick-input"/.test(html)],
  ['quick mode detection', /mode=quick-add|quickMode/.test(app)],
  ['Tauri toggle listener', /quick-add-toggle/.test(app)],
  ['quick input focus', /quickInput\.focus\(\)/.test(app)],
  ['quick window outside-click dismissal', /quickApp\.addEventListener\('mousedown'/.test(app)],
  ['quick task save fields', /priority: p\.priority/.test(app) && /repeat: p\.repeat/.test(app) && /tags: p\.tags/.test(app)]
];

const failures = checks.filter(([, pass]) => !pass);
for (const [name, pass] of checks) console.log(`${pass ? '✓' : '✗'} ${name}`);
if (failures.length) process.exit(1);
console.log('Quick-add mode smoke: PASS');
