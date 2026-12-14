#!/usr/bin/env node
// Splits public/data/projects/project-samples-*.json into three tiers:
//   admin/      owner-only: every original field (names, identifiers, provenance)
//   comparison/ markers and reference mutations only (no names, no identifiers)
//   public/     display fields only (sample ID, haplogroup, test type, flags)
//
// Safety rules:
//   - Read-only on the input. Never deletes or edits source files.
//   - Writes only into the output directory given on the command line.
//   - Refuses to write into the repository's public/ tree.
//   - Verifies counts, id uniqueness and forbidden-field absence before finishing.
//   - Admin output contains personal data: keep it out of Git (see .gitignore).
//
// Usage:  node scripts/split-project-samples.mjs <inputDir> <outputDir>

import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { join, resolve, relative, isAbsolute } from 'node:path';

const [, , inputArg, outputArg] = process.argv;
if (!inputArg || !outputArg) {
  console.error('Usage: node scripts/split-project-samples.mjs <inputDir> <outputDir>');
  process.exit(2);
}

const inputDir = resolve(inputArg);
const outputDir = resolve(outputArg);
const repoPublic = resolve(new URL('../public', import.meta.url).pathname);

// Never write into the served public tree.
const rel = relative(repoPublic, outputDir);
if (!rel.startsWith('..') && !isAbsolute(rel)) {
  console.error('Refusing to write inside the served public/ tree:', outputDir);
  process.exit(2);
}

// Field tiers. Anything not listed in a tier is dropped from that tier.
const COMPARISON_FIELDS = [
  'id', 'y', 'yRoot', 'declaredPanel', 'availableMarkerLoci',
  'availableMarkerSlots', 'resultType', 'verification', 'quality',
];
const PUBLIC_FIELDS = ['id', 'sampleId', 'yRoot', 'testType', 'dataFlags'];

// Fields that must never appear in comparison or public output.
const FORBIDDEN_OUTSIDE_ADMIN = [
  'displayName', 'personId', 'identityStatus', 'country', 'ageBP', 'ageText',
  'provenance', 'sourceURLs', 'projects', 'mt',
];

function pick(record, fields) {
  const out = {};
  for (const f of fields) if (record[f] !== undefined) out[f] = record[f];
  return out;
}

function findRecords(doc, file) {
  if (Array.isArray(doc)) return doc;
  const arr = Object.values(doc).find(Array.isArray);
  if (!arr) throw new Error(`No record array found in ${file}`);
  return arr;
}

const files = readdirSync(inputDir)
  .filter((f) => /^project-samples-\d+\.json$/.test(f))
  .sort();
if (files.length === 0) {
  console.error('No project-samples-*.json files in', inputDir);
  process.exit(1);
}

for (const sub of ['admin', 'comparison', 'public']) {
  mkdirSync(join(outputDir, sub), { recursive: true });
}

const totals = { input: 0, admin: 0, comparison: 0, public: 0 };
const allIds = new Set();
const problems = [];

for (const file of files) {
  const raw = readFileSync(join(inputDir, file), 'utf8');
  const doc = JSON.parse(raw);
  const records = findRecords(doc, file);
  totals.input += records.length;

  const adminRecs = records;
  const compRecs = records.map((r) => pick(r, COMPARISON_FIELDS));
  const pubRecs = records.map((r) => pick(r, PUBLIC_FIELDS));

  for (const r of records) {
    if (allIds.has(r.id)) problems.push(`duplicate id across files: ${r.id}`);
    allIds.add(r.id);
  }

  const wrap = (recs) => (Array.isArray(doc) ? recs : { ...doc, records: recs });
  writeFileSync(join(outputDir, 'admin', file), JSON.stringify(wrap(adminRecs)));
  writeFileSync(join(outputDir, 'comparison', file), JSON.stringify(wrap(compRecs)));
  writeFileSync(join(outputDir, 'public', file), JSON.stringify(wrap(pubRecs)));

  totals.admin += adminRecs.length;
  totals.comparison += compRecs.length;
  totals.public += pubRecs.length;
}

// Verification pass: re-read what was written, not what was held in memory.
for (const tier of ['comparison', 'public']) {
  for (const file of files) {
    const doc = JSON.parse(readFileSync(join(outputDir, tier, file), 'utf8'));
    const recs = findRecords(doc, file);
    for (const r of recs) {
      for (const bad of FORBIDDEN_OUTSIDE_ADMIN) {
        if (bad in r) problems.push(`${tier}/${file} leaks field "${bad}"`);
      }
    }
  }
}

if (totals.admin !== totals.input || totals.comparison !== totals.input || totals.public !== totals.input) {
  problems.push(`count mismatch: input=${totals.input} admin=${totals.admin} comparison=${totals.comparison} public=${totals.public}`);
}

const report = {
  generatedAt: new Date().toISOString(),
  files: files.length,
  records: totals.input,
  uniqueIds: allIds.size,
  tiers: { admin: totals.admin, comparison: totals.comparison, public: totals.public },
  problems,
  ok: problems.length === 0,
};
writeFileSync(join(outputDir, 'split-report.json'), JSON.stringify(report, null, 2));

console.log(JSON.stringify({ ok: report.ok, files: report.files, records: report.records, uniqueIds: report.uniqueIds, problems: problems.length }, null, 2));
if (!report.ok) process.exit(1);
