import assert from 'node:assert/strict';
import { pageData, plansData, schema } from './pageDataSpike.ts';
import { inventory, design } from '../packages/engine/src/design.ts';
import { plans, detail } from './plansSpikeView.ts';
const items = inventory('packages/reports/src/components');
const data = plansData(
	'PlansFactory',
	design(items, plans, '').views!,
	design(items, detail, '').views!
);
assert.equal(data.query.select.length, schema.length);
assert(!data.views[0]!.select.includes('description'));
assert.deepEqual(data.views[1]!.select, ['title', 'description', 'steps']);
assert(
	data.fields.find((f) => f.key === 'stepProgress')!.consumers.includes('Plans / Meter.value')
);
const view = [{ component: 'Label', props: { text: 'label' } }];
const brief = { view, name: 'Example', bindings: {} };
assert.throws(() => pageData('demo', 'Example', schema, [brief]), /Unmapped/);
assert.throws(
	() =>
		pageData('demo', 'Example', schema, [
			{ ...brief, bindings: { label: { fields: ['missing'] } } }
		]),
	/Unknown/
);
const minimal = pageData('demo', 'Example', schema, [
	{ ...brief, bindings: { label: { fields: ['title'] } } }
]);
assert.deepEqual(minimal.query.select, ['title']);
console.log('Page fields, component consumers, minimal selection and unbound field refusal passed');
