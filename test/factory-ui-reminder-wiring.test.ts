import { expect, test } from 'vitest';
import { withTempRepo } from './support/temporary';
import { planUi, uiStates } from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import { buildInstructions } from '../src/commands/development-tooling/factory-command/uiWiringRun';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
const tile = 'packages/hub/src/components/projects-sessions/ReminderAgendaTile.svelte';
const page = 'packages/hub/src/built/pages/HubRemindersPage.svelte';
function binding(component: string, prop: string, kind: string) {
	return {
		component,
		prop,
		kind,
		selector: component + '.' + prop,
		label: prop,
		factory: 'RemindersFactory',
		step: kind === 'action' ? 'open-detail' : 'present-row',
		port: prop
	};
}
const states = uiStates.map((name) => ({ name, when: name, shows: name }));
test('standalone reminder Open delegates by literal action, while the page can bind its row callback', () =>
	withTempRepo(({ root }) => {
		const bindings = [
			binding(tile, 'onOpen', 'action'),
			binding(tile, 'openLabel', 'field'),
			binding(page, 'work', 'field')
		];
		const plan = planUi(root, 'Reminders', [], { bindings, states });
		expect(plan.issues).toEqual([]);
		const prompt = buildInstructions(plan, true);
		expect(prompt).toContain('Render both work and personal groups');
		expect(prompt).toContain(tile);
		expect(prompt).toContain(page);
		const example = prompt.match(
			/<button type="button" data-action="onOpen"[^>]*>\{openLabel\}<\/button>/
		)?.[0];
		expect(example).toBeDefined();
		expect(example).not.toMatch(/onclick|row\./);
		expect(prompt).toContain('onclick={row.onOpen}');
		const check = (button: string) =>
			verifyUi(
				plan,
				JSON.stringify({
					files: [
						{ path: tile, content: '<script>let {openLabel}=$props()</script>' + button },
						{
							path: page,
							content:
								'<script>let {work}=$props()</script><section data-field="work">{work.heading}</section>'
						}
					]
				}),
				{ shared: [] }
			);
		expect(check(example!)).toEqual([]);
		for (const action of [
			'',
			'data-action="openLabel"',
			'data-action="open"',
			'data-action={openLabel}'
		]) {
			expect(check(example!.replace('data-action="onOpen"', action)).join()).toContain(
				'Undeclared action on button'
			);
		}
		expect(buildInstructions({ ...plan, target: 'Vault' }, true)).not.toContain(example);
		expect(buildInstructions({ ...plan, bindings: plan.bindings.slice(1) }, true)).not.toContain(
			example
		);
	}));

test('live build instructions isolate direct props by file and explain unsupported local state', () =>
	withTempRepo(({ root }) => {
		const bindings = [
			binding(tile, 'onOpen', 'action'),
			binding(tile, 'openLabel', 'field'),
			binding(page, 'work', 'field')
		];
		const plan = planUi(root, 'Reminders', [], { bindings, states });
		const text = buildInstructions(plan, false);
		expect(text).toContain('let { onOpen, openLabel } = $props();');
		expect(text).toContain('let { work } = $props();');
		expect(text).not.toContain('let { onOpen, openLabel, work }');
		const content =
			'<script lang="ts">let { onOpen, openLabel } = $props(); let secretLocal = $state(0);</script>';
		const issues = verifyUi(plan, JSON.stringify({ files: [{ path: tile, content }] })).join();
		expect(issues).toContain('Only type declarations and direct $props() destructuring');
		expect(issues).not.toContain('secretLocal');
		expect(buildInstructions(plan, true)).not.toContain('let { onOpen, openLabel } = $props();');
	}));
