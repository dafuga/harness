import { expect, test } from 'vitest';
import {
	captureAnnotatedViews,
	populatedStates
} from '../src/commands/development-tooling/factory-command/uiWiringCapture';
import { wiring } from '../src/commands/development-tooling/factory-command/uiWiringPlan';

const component = 'packages/reports/src/built/components/HubQuotaRing.svelte';
const plan = wiring.parse({
	version: 1,
	target: 'HubQuotaRing',
	kind: 'component',
	inventory: [],
	bindings: [
		{
			kind: 'field',
			component,
			selector: 'div.big',
			label: 'Quota',
			prop: 'view',
			factory: 'ReadQuota',
			step: 'read-quota',
			port: 'quota',
			module: 'read',
			moduleSha256: null,
			definitionSha256: null
		}
	],
	states: [
		{ name: 'populated', when: 'visible', shows: 'quota' },
		{ name: 'empty', when: 'empty', shows: 'message' }
	],
	issues: []
});
test('only planned fields enter a populated fixture, with explicit empty readings', () => {
	const states = populatedStates(plan, { view: { percent: 44 }, unplanned: 'ignore' });
	expect(states[0]).toEqual({
		...plan.states[0],
		fixtureProps: { [component]: { view: { percent: 44 } } }
	});
	expect(states[1]).toMatchObject({
		fixtureProps: { [component]: { view: { rows: [], percent: null, count: 0, credits: null } } }
	});
	expect(plan.states[0]).not.toHaveProperty('fixtureProps');
});
test('the approved board supplies populated quota rows through the capture command', async () => {
	const html =
		'<div class="big">44% left</div><ul class="rows"><li><span class="pct">44% left</span><span class="nm">Test <em>week</em></span><span class="rs">Tue</span></li></ul>';
	const result = await captureAnnotatedViews(
		process.cwd(),
		{ artboards: [{ name: 'Desktop', html, viewport: 'desktop' }] },
		plan
	);
	expect(result.states?.[0]).toMatchObject({
		fixtureProps: {
			[component]: {
				view: {
					percent: 44,
					count: 1,
					rows: [{ label: 'Test week', left: 44, weekly: true, reset: 'Tue' }]
				}
			}
		}
	});
});
test('empty lists retain the planned shared heading and populated data stays scoped to its owner', () => {
	const page = 'src/pages/ProjectFactories.svelte';
	const heading = 'packages/reports/src/built/components/PageHeading.svelte';
	const input = wiring.parse({
		...plan,
		target: 'ProjectFactories',
		kind: 'page',
		bindings: [
			{ ...plan.bindings[0], component: page, prop: 'factories' },
			{ ...plan.bindings[0], component: heading, prop: 'title' }
		]
	});
	const factories = [{ id: '1', title: 'Example' }];
	const states = populatedStates(input, { title: 'Factories', factories });
	expect(states.map((s) => 'when' in s && s.fixtureProps)).toEqual([
		{ [page]: { factories }, [heading]: { title: 'Factories' } },
		{ [page]: { factories: [] }, [heading]: { title: 'Factories' } }
	]);
});
test('planned interactions click the trigger and preserve explicit exclusions and props', () => {
	const states = [
		{ name: 'closed', when: 'clicked', shows: 'ring' },
		{ name: 'disabled', notApplicable: 'read-only' },
		{
			name: 'populated',
			when: 'ready',
			shows: 'usage',
			fixtureProps: { [component]: { view: null } }
		}
	];
	const input = wiring.parse({ ...plan, states });
	const actual = populatedStates(input, { view: { percent: 64 } });
	expect(actual[0]).toMatchObject({ reach: { clicks: [{ selector: 'button.close' }] } });
	expect(actual.slice(1)).toEqual(states.slice(1));
	expect(populatedStates(input, {})).toEqual(states);
});
test('details states accept spaced or hyphenated names and use native summary activation', () => {
	const states = ['repository details expanded', 'repository-details-collapsed'].map((name) => ({
		name,
		when: 'selected',
		shows: 'details'
	}));
	const input = wiring.parse({
		...plan,
		target: 'ProjectDetail',
		states,
		bindings: [
			{ ...plan.bindings[0], component: 'src/pages/ProjectDetail.svelte', prop: 'project' }
		]
	});
	const result = populatedStates(input, { project: { id: 'example', name: 'Example' } });
	expect(result[0]).toMatchObject({ reach: { clicks: [{ selector: 'summary' }] } });
	expect(result[1]).toMatchObject({ sameViewAs: 'populated' });
});
