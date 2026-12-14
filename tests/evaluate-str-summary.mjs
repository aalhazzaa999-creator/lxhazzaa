// Unit tests for summarizeEvaluation(): metric arithmetic on a known synthetic result.
import assert from 'node:assert/strict';
import { summarizeEvaluation } from '../scripts/evaluate-str.mjs';

const rows = [
  { kitId: 'T1', truth: 'J-M172', proposed: 'J-M172', status: 'exactTerminal' },
  { kitId: 'T2', truth: 'J-M172', proposed: 'J-M304', status: 'supportedAncestor' },
  { kitId: 'T3', truth: 'R-M269', proposed: 'J-M172', status: 'wrongBranch' },
  { kitId: 'T4', truth: 'R-M269', proposed: null, status: 'unresolved' },
  { kitId: 'T5', truth: 'R-L21', proposed: 'R-L21', status: 'exactTerminal' },
];
const result = {
  targets: 5, groups: 3,
  counts: { exactTerminal: 2, supportedAncestor: 1, wrongBranch: 1, beyondKnownTruth: 0, unresolved: 1 },
  rows,
};
const s = summarizeEvaluation(result);
assert.equal(s.finalMutationAccuracyPct, 40, 'exact terminal 2/5');
assert.equal(s.parentPathAccuracyPct, 60, 'exact + ancestor 3/5');
assert.equal(s.wrongBranchPct, 20, 'wrong branch 1/5');
assert.equal(s.unresolvedPct, 20, 'unresolved 1/5');
assert.equal(s.byTopBranch.J.targets, 2);
assert.equal(s.byTopBranch.J.finalMutationAccuracyPct, 50);
assert.equal(s.byTopBranch.R.targets, 3);
assert.equal(s.byTopBranch.R.wrongBranch, 1);
assert.equal(s.byTopBranch.R.unresolved, 1);
assert.match(s.notice, /Not a general accuracy claim/);
assert.throws(() => summarizeEvaluation({ targets: 0, counts: {} }), /required/);
// No identifiers in the summary output.
assert.equal(JSON.stringify(s).includes('T1'), false, 'kit identifiers must not appear in summary');
console.log('evaluate-str-summary: 9 assertions passed');
