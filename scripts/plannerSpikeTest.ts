import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { factories, plan, pageBrief, exampleBrief } from './plannerSpike.ts';
const entries = factories();
const never = (): never => {
	throw Error('Unexpected module search');
};
const factory = plan(pageBrief, entries, never);
assert(factory.action === 'reuse');
console.log(
	factory.action,
	factory.factory?.name,
	factory.shortlist.map((f) => f.name)
);
assert.equal(factory.action, 'reuse');
assert.equal(factory.factory?.name, 'PlansFactory');
assert(factory.shortlist.some((i) => i.name === 'PlansFactory'));
assert.equal(plan({ ...pageBrief, permissions: [] }, entries, never).action, 'review');
assert.equal(plan({ goal: pageBrief.goal }, entries, never).action, 'review');
assert.equal(plan(pageBrief, [...entries, factory.factory!], never).action, 'review');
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
