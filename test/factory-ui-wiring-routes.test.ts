import { test, expect } from 'vitest';
import { withTempRepo } from './support/temporary';
import { planUi } from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import { buildInstructions } from '../src/commands/development-tooling/factory-command/uiWiringRun';
import {
	bindings,
	inventory,
	path,
	plainRouteBadSources,
	plainRouteDraftBadSources,
	ready,
	source,
	states,
	tasksRoute,
	wave
} from './support/factories/factoryUiWiringFixture';

test('plain anchors satisfy only exact safe planned routes without callbacks', () =>
	withTempRepo((repo) => {
		ready(repo.root);
		const routeInventory = [...inventory, { tag: 'a', selector: '#tasks', href: '/tasks' }];
		const plan = planUi(repo.root, 'Cart', routeInventory, {
			bindings: [...bindings, tasksRoute],
			states
		});
		expect(plan.issues).toEqual([]);
		const plain = source + '<a href="/tasks">Tasks</a>';
		expect(verifyUi(plan, wave(plain))).toEqual([]);
		expect(verifyUi(plan, wave(plain), { shared: [] })).toEqual([]);
		expect(buildInstructions(plan, false)).toContain('<a href="/tasks">');
		expect(buildInstructions(plan, true)).toContain('<a href="/tasks">');
		for (const bad of plainRouteBadSources(plain))
			expect(verifyUi(plan, wave(bad)), bad).not.toEqual([]);
		for (const bad of plainRouteDraftBadSources())
			expect(verifyUi(plan, wave(bad), { shared: [] }), bad).not.toEqual([]);
		expect(verifyUi(plan, wave(source + '<a href="/other">Other</a>')).join()).toContain(
			'Unplanned plain route on a: /other'
		);
		expect(verifyUi(plan, wave(source + '<a href="javascript:alert(1)">X</a>')).join()).toContain(
			'Unsafe plain route on a'
		);
		const unsafe = planUi(repo.root, 'Cart', routeInventory, {
			bindings: [...bindings, { ...tasksRoute, step: '//evil.example/tasks' }],
			states
		});
		expect(
			verifyUi(unsafe, wave(source + '<a href="//evil.example/tasks">X</a>')).length
		).toBeGreaterThan(0);
	}));
test('non-draft prompt pins the exact $props shape with a per-path example the parser accepts', () =>
	withTempRepo((repo) => {
		ready(repo.root);
		const routeInventory = [...inventory, { tag: 'a', selector: '#tasks', href: '/tasks' }];
		const route = { ...tasksRoute, label: 'Tasks & <Projects> {now}' };
		const plan = planUi(repo.root, 'Cart', routeInventory, {
			bindings: [...bindings, route],
			states
		});
		expect(plan.issues).toEqual([]);
		const prompt = buildInstructions(plan, false);
		const example = [
			'<script lang="ts">import type { CartProps } from \'./Cart.types\';let {openCart,total}: CartProps = $props();</script>',
			'<button type="button" data-action="openCart" onclick={openCart}>Open cart</button>',
			'<span data-field="total">{total}</span>',
			'<a href="/tasks">Tasks &amp; &lt;Projects&gt; &#123;now&#125;</a>'
		].join('\n');
		expect(prompt).toContain('Example for ' + path + ':\n' + example);
		expect(verifyUi(plan, wave(example))).toEqual([]);
		for (const phrase of [
			'let { ... }: <ComponentName>Props = $props();',
			"import type { <ComponentName>Props } from './<ComponentName>.types';",
			'No defaults',
			'no alias',
			'no rest',
			'No runtime imports and no other runtime logic',
			'exactly one direct event',
			'Display each field directly'
		])
			expect(prompt, phrase).toContain(phrase);
		expect(prompt).not.toContain('or the appropriate event');
		expect(buildInstructions(plan, true)).not.toContain('Props = $props()');
	}));
