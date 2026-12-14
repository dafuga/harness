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
		factory: kind === 'field' && component === page ? 'ReadReminders' : 'ui-local',
		step: kind === 'field' && component === page ? 'read-reminders' : prop,
		port: kind === 'field' && component === page ? 'liveReminders' : prop,
		apiRequest: kind === 'field' && component === page ? 'GET /api/reminders' : 'local only'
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
		const legacyPlan = planUi(root, 'Reminders', [], {
			bindings: bindings.map((b) => ({ ...b, factory: 'RemindersFactory', step: 'present-row' })),
			states
		});
		expect(legacyPlan.issues.some((i) => /Umbrella factory RemindersFactory/i.test(i))).toBe(true);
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
