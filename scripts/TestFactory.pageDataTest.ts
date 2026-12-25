// @harness-uid u_gxulcfnx24
import assert from 'node:assert/strict';
import { pageData, plansData, schema } from './UIPlanFactory.pageData';
import { inventory, design } from '../packages/engine/src/lib/development-tooling/design';
import { plans, detail } from './DesignFactory.plansView';
const items = inventory('packages/reports/src/components');
const data = plansData(design(items, plans, '').views!, design(items, detail, '').views!);
assert.deepEqual(
	data.query.select.slice().sort(),
	schema
		.map((f) => f.key)
		.filter((k) => k !== 'hasTimeline')
		.sort()
);
assert(!data.views[0]!.select.includes('description'));
assert.deepEqual(data.views[1]!.select, ['title', 'description', 'steps']);
assert(
	data.fields.find((f) => f.key === 'stepProgress')!.consumers.includes('Plans / PlanCard.card')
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
