#!/usr/bin/env node
// Splits public/data/projects/project-samples-*.json into three tiers.
//
//   admin/       owner-only: every original field (identifiers, provenance, source links)
//   comparison/  Y haplogroup path and marker-availability counts, no identifiers.
//                NOTE: the current project files contain no STR marker values, only
//                SNP paths (y) and counts (declaredPanel, availableMarkerLoci/Slots).
//                STR values would have to come from the source PDFs, which are not in the repo.
//   public/      fields the public tree reads: id, sampleId, recordType, resultType,
//                verification, y, yRoot, sexGroup, testType, dataFlags, availableMarkerSlots.
//                sourceURLs, projects, provenance, personId, displayName, identityStatus,
//                ageBP, ageText, mt are never published. country only with PUBLISH_COUNTRY=1.
//
// Safety:
//   - Read-only on the input; never deletes or edits source files.
//   - Writes only to the output directory argument, which must be outside the served public/ tree.
//   - Verifies: record counts per tier, id uniqueness, forbidden fields absent, and that the
//     yRoot / resultType / verification / testType distributions in comparison and public
//     equal the input distributions.
//
// Usage:  node scripts/split-project-samples.mjs <inputDir> <outputDir>

import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { join, resolve, relative, isAbsolute } from 'node:path';

const [, , inputArg, outputArg] = process.argv;
if (!inputArg || !outputArg) {
  console.error('Usage: node scripts/split-project-samples.mjs <inputDir> <outputDir>');
  process.exit(2);
}

const inputDir = resolve(inputArg);
const outputDir = resolve(outputArg);
const servedPublic = resolve(new URL('../public', import.meta.url).pathname);
const rel = relative(servedPublic, outputDir);
if (!rel.startsWith('..') && !isAbsolute(rel)) {
  console.error('Refusing to write inside the served public/ tree:', outputDir);
  process.exit(2);
}

const PUBLISH_COUNTRY = process.env.PUBLISH_COUNTRY === '1';

const COMPARISON_FIELDS = [
  'id', 'y', 'yRoot', 'declaredPanel', 'availableMarkerLoci', 'availableMarkerSlots',
  'resultType', 'verification', 'recordType', 'sexGroup', 'testType', 'dataFlags', 'quality',
];
const PUBLIC_FIELDS = [
  'id', 'sampleId', 'recordType', 'resultType', 'verification', 'y', 'yRoot',
  'sexGroup', 'testType', 'dataFlags', 'availableMarkerSlots',
  ...(PUBLISH_COUNTRY ? ['country'] : []),
];

// Never allowed outside the admin tier.
const FORBIDDEN_OUTSIDE_ADMIN = [
  'displayName', 'personId', 'identityStatus', 'ageBP', 'ageText', 'provenance',
  'sourceURLs', 'projects', 'mt', ...(PUBLISH_COUNTRY ? [] : ['country']),
];
const DISTRIBUTION_FIELDS = ['yRoot', 'resultType', 'verification', 'testType'];

function pick(record, fields) {
  const out = {};
  for (const f of fields) if (record[f] !== undefined) out[f] = record[f];
  return out;
}

function findRecords(doc, file) {
  if (Array.isArray(doc)) return doc;
  const arr = Object.values(doc).find(Array.isArray);
  if (!arr) throw new Error(`No record array in ${file}`);
  return arr;
}

function histogram(records, field) {
  const h = {};
  for (const r of records) {
    const k = String(r[field] ?? 'null');
    h[k] = (h[k] || 0) + 1;
  }
  return h;
}

function sameHistogram(a, b) {
  const ka = Object.keys(a).sort();
  const kb = Object.keys(b).sort();
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && a[k] === b[k]);
}

const files = readdirSync(inputDir).filter((f) => /^project-samples-\d+\.json$/.test(f)).sort();
if (files.length === 0) {
  console.error('No project-samples-*.json files in', inputDir);
  process.exit(1);
}
for (const sub of ['admin', 'comparison', 'public']) mkdirSync(join(outputDir, sub), { recursive: true });

const problems = [];
const allRecords = [];
const seenIds = new Set();
const written = { admin: 0, comparison: 0, public: 0 };

for (const file of files) {
  const doc = JSON.parse(readFileSync(join(inputDir, file), 'utf8'));
  const records = findRecords(doc, file);
  const wrap = (recs) => (Array.isArray(doc) ? recs : { ...doc, records: recs });

  for (const r of records) {
    if (seenIds.has(r.id)) problems.push(`duplicate id across files: ${r.id}`);
    seenIds.add(r.id);
  }
  allRecords.push(...records);

  writeFileSync(join(outputDir, 'admin', file), JSON.stringify(wrap(records)));
  writeFileSync(join(outputDir, 'comparison', file), JSON.stringify(wrap(records.map((r) => pick(r, COMPARISON_FIELDS)))));
  writeFileSync(join(outputDir, 'public', file), JSON.stringify(wrap(records.map((r) => pick(r, PUBLIC_FIELDS)))));
  written.admin += records.length;
  written.comparison += records.length;
  written.public += records.length;
}

// Verification pass: re-read the files that were written, not the memory copies.
const readBack = { comparison: [], public: [] };
for (const tier of ['comparison', 'public']) {
  for (const file of files) {
    const recs = findRecords(JSON.parse(readFileSync(join(outputDir, tier, file), 'utf8')), file);
    readBack[tier].push(...recs);
    for (const r of recs) {
      for (const bad of FORBIDDEN_OUTSIDE_ADMIN) {
        if (bad in r) problems.push(`${tier}/${file} leaks "${bad}"`);
      }
    }
  }
}

const inputCount = allRecords.length;
for (const tier of ['admin', 'comparison', 'public']) {
  if (written[tier] !== inputCount) problems.push(`${tier} count ${written[tier]} != input ${inputCount}`);
}
if (readBack.comparison.length !== inputCount) problems.push('comparison read-back count mismatch');
if (readBack.public.length !== inputCount) problems.push('public read-back count mismatch');

const distribution = {};
for (const field of DISTRIBUTION_FIELDS) {
  const base = histogram(allRecords, field);
  distribution[field] = {
    inputEqualsComparison: sameHistogram(base, histogram(readBack.comparison, field)),
    inputEqualsPublic: sameHistogram(base, histogram(readBack.public, field)),
  };
  if (!distribution[field].inputEqualsComparison) problems.push(`comparison distribution of ${field} differs from input`);
  if (!distribution[field].inputEqualsPublic) problems.push(`public distribution of ${field} differs from input`);
}

const report = {
  generatedAt: new Date().toISOString(),
  files: files.length,
  records: inputCount,
  uniqueIds: seenIds.size,
  publishCountry: PUBLISH_COUNTRY,
  distribution,
  problems,
  ok: problems.length === 0,
};
writeFileSync(join(outputDir, 'split-report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ ok: report.ok, files: report.files, records: report.records, uniqueIds: report.uniqueIds, publishCountry: PUBLISH_COUNTRY, problems: problems.length }, null, 2));
if (!report.ok) process.exit(1);
