#!/usr/bin/env node
// Uploads the owner-only tiers (admin, comparison) produced by split-project-samples.mjs
// to the private Supabase Storage bucket, then reads every object back and compares SHA-256.
//
// Secrets: read ONLY from environment variables. Nothing secret is stored in the repo.
//   SUPABASE_URL                 e.g. https://<project-ref>.supabase.co
//   SUPABASE_SERVICE_ROLE_KEY    owner's service key, set in the owner's own shell
//
// Usage:
//   node scripts/upload-private-tiers.mjs <splitOutputDir> [--dry-run]
//
// --dry-run lists what would be uploaded and checks sizes, without any network call.
// Bucket is private (lx-dna-private). Nothing here changes bucket settings or policies.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';

const BUCKET = 'lx-dna-private';
const PREFIX = 'project-samples/2026-12-snapshot';
const TIERS = ['admin', 'comparison'];
const MAX_BYTES = 20 * 1024 * 1024;

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const dir = args.find((a) => !a.startsWith('--'));
if (!dir) {
  console.error('Usage: node scripts/upload-private-tiers.mjs <splitOutputDir> [--dry-run]');
  process.exit(2);
}
const root = resolve(dir);

const plan = [];
for (const tier of TIERS) {
  for (const file of readdirSync(join(root, tier)).filter((f) => f.endsWith('.json')).sort()) {
    const local = join(root, tier, file);
    const size = statSync(local).size;
    if (size > MAX_BYTES) throw new Error(`${tier}/${file} is ${size} bytes, above bucket limit`);
    const bytes = readFileSync(local);
    plan.push({ object: `${PREFIX}/${tier}/${file}`, bytes, sha256: createHash('sha256').update(bytes).digest('hex'), size });
  }
}
console.log(JSON.stringify({ bucket: BUCKET, objects: plan.length, totalBytes: plan.reduce((s, p) => s + p.size, 0), dryRun }, null, 2));
if (dryRun) process.exit(0);

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in your shell. Nothing was uploaded.');
  process.exit(2);
}
const headers = { apikey: key, Authorization: `Bearer ${key}` };

let failures = 0;
for (const p of plan) {
  const put = await fetch(`${url}/storage/v1/object/${BUCKET}/${p.object}`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json', 'x-upsert': 'true' },
    body: p.bytes,
  });
  if (!put.ok) { failures++; console.error('upload failed:', p.object, put.status); continue; }
  const get = await fetch(`${url}/storage/v1/object/authenticated/${BUCKET}/${p.object}`, { headers });
  const back = Buffer.from(await get.arrayBuffer());
  const same = get.ok && createHash('sha256').update(back).digest('hex') === p.sha256;
  if (!same) { failures++; console.error('read-back mismatch:', p.object); }
}
console.log(JSON.stringify({ uploaded: plan.length - failures, failures }, null, 2));
if (failures) process.exit(1);
