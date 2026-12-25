// @harness-uid u_734hpuozyq
import assert from 'node:assert/strict';
import { design, inventory } from '../packages/engine/src/lib/development-tooling/design';
import { plans, detail } from './DesignFactory.plansView';
import { compose } from '../packages/engine/src/index';
const root = 'packages/reports/src/components';
const all = inventory(root, { $reports: 'packages/reports/src', $shared: root });
const resolved = design(all, [...plans, ...detail], '$shared/');
console.log(
	'Decisions',
	resolved.decisions.filter((d) => d.action !== 'reuse')
);
assert(resolved.views);
assert.equal(resolved.views[0]!.slots!.children![0]!.component, 'PageHeader');
assert(
	all.find((x) => x.name === 'StatusLabel')!.usedBy.some((u) => u.endsWith('/PlanCard.svelte'))
);
const text = compose(resolved.catalog, resolved.views);
assert.equal(text.match(/#each vm.cards/g)?.length, 1);
const example = {
	name: 'OrbitIndicator',
	props: ['radius'],
	required: ['radius'],
	tier: 'atom',
	source: 'kit/OrbitIndicator.svelte',
	usedBy: []
};
const intent = [{ role: 'orbit indicator', props: { radius: 'r' } }];
assert.equal(design(all, intent, '').decisions[0]!.action, 'propose');
assert.equal(design([...all, example], intent, '').decisions[0]!.action, 'reuse');
assert.equal(design([example, { ...example, source: 'elsewhere' }], intent, '').views, null);
assert.equal(design([example], [{ role: 'orbit indicator' }], '').decisions[0]!.action, 'review');
console.log(
	'Inventory, reuse, dynamic addition, ordering, usage and missing/ambiguous contracts passed'
);
