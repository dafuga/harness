// @harness-uid u_z3msss6i6j
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { factories, plan, exampleBrief } from './UIPlanFactory.planner';
// Search is for explicit operations, independent of the Plans read path.
const operationBrief = {
	goal: 'Verify a Tracker backup snapshot before restoring it to an empty store.',
	context: { app: 'Tracker hub', actsFor: 'admin', environment: 'live' },
	permissions: [
		{ action: 'backup:read', scope: 'object-storage-snapshot' },
		{ action: 'backup:restore', scope: 'empty-target-store' }
	],
	outputs: ['verified-summary']
};
const entries = factories();
const never = (): never => {
	throw Error('Unexpected module search');
};
const factory = plan(operationBrief, entries, never);
assert(factory.action === 'reuse');
console.log(
	factory.action,
	factory.factory?.name,
	factory.shortlist.map((f) => f.name)
);
assert.equal(factory.action, 'reuse');
assert.equal(factory.factory?.name, 'BackupServerFactory');
assert(factory.shortlist.some((i) => i.name === 'BackupServerFactory'));
assert.equal(plan({ ...operationBrief, permissions: [] }, entries, never).action, 'review');
assert.equal(plan({ goal: operationBrief.goal }, entries, never).action, 'review');
assert.equal(plan(operationBrief, [...entries, factory.factory!], never).action, 'review');
const proposal = plan(exampleBrief, entries);
writeFileSync('.cache/harness/rbscd6/modules.json', JSON.stringify(proposal, null, 2));
console.log(
	proposal.action,
	proposal.modules.map((m) => m.candidates.map((c) => c.name))
);
assert.equal(proposal.action, 'consider composition');
for (const [i, name] of ['check-access', 'read-hub', 'render-sheet'].entries()) {
	assert(
		proposal.modules[i]!.candidates.some((m) => m.name === name),
		name
	);
}
