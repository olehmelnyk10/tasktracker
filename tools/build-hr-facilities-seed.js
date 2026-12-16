'use strict';
/**
 * Generates HrFacilitiesSeed.gs (const HR_FACILITIES_SEED) from facilities.json
 * of ramedas-reports-agent.
 *
 * Only facility data is exported: [id, name, region, address, aliases].
 * Personal contacts (names/phones of staff) are intentionally dropped.
 *
 * Usage:
 *   node tools/build-hr-facilities-seed.js [path/to/facilities.json]
 */
const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..');
const src = path.resolve(process.argv[2] ||
  path.join(repoRoot, '..', '..', 'ramedas-reports-agent', 'data', 'facilities.json'));
const out = path.join(repoRoot, 'HrFacilitiesSeed.gs');

const list = JSON.parse(fs.readFileSync(src, 'utf8'));
if (!Array.isArray(list)) throw new Error('facilities.json must contain an array');

const clean = s => String(s === null || s === undefined ? '' : s).replace(/\s+/g, ' ').trim();
const rows = list
  .filter(f => f && clean(f.canonical_name))
  .map(f => [
    clean(f.id),
    clean(f.canonical_name),
    clean(f.region),
    clean(f.address),
    (Array.isArray(f.short_aliases) ? f.short_aliases : []).map(clean).filter(Boolean).join('; ')
  ]);

const body = [
  '/**',
  ' * HRM: seed data for the HR_Facilities sheet (generated, do not edit by hand).',
  ' * Source: ramedas-reports-agent/data/facilities.json, ' + rows.length + ' facilities.',
  ' * Regenerate: node tools/build-hr-facilities-seed.js',
  ' * Row format: [id, name, region, address, aliases]. Staff contacts are excluded.',
  ' */',
  'const HR_FACILITIES_SEED = [',
  rows.map(r => '  ' + JSON.stringify(r)).join(',\n'),
  '];',
  ''
].join('\n');

fs.writeFileSync(out, body, 'utf8');
console.log('Wrote ' + rows.length + ' facilities to ' + path.relative(process.cwd(), out));
