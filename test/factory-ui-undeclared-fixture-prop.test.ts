import { describe, expect, it } from 'vitest';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import type { UiWiringPlan } from '../src/commands/development-tooling/factory-command/uiWiringSource.types';

const COMP_PATH = 'packages/reports/src/built/components/ChiefOfStaffWidget.svelte';

function planWithExtraFixtureProp(includeSession: boolean): UiWiringPlan {
	return {
		target: 'ChiefOfStaffWidget',
		kind: 'component',
		model: 'gemini-4-hydrogen:medium',
		issues: [],
		design: [{ viewport: 'desktop', html: '<section class="cos-widget"><div class="cos-messages"></div></section>', css: '.cos-widget { width: 100%; }' }],
		bindings: [
			{ kind: 'field', selector: 'div.cos-messages', label: 'Messages', component: COMP_PATH, prop: 'messages', factory: 'ui-local', step: 'messages', port: 'messages' }
		],
		states: [
			{
				name: 'populated',
				when: 'Widget open',
				shows: 'Messages visible',
				fixtureProps: {
					[COMP_PATH]: {
						messages: [{ id: 'm1', text: 'Hello' }],
						...(includeSession ? { session: { actor: 'Sam Example' } } : {})
					}
				}
			}
		]
	} as unknown as UiWiringPlan;
}

const COMPONENT_WITHOUT_SESSION = `<script lang="ts">
	let {
		messages = []
	}: {
		messages?: Array<{ id: string; text: string }>;
	} = $props();
</script>
<section class="cos-widget">
	<div class="cos-messages" data-field="messages">
		{#each messages as m (m.id)}<p>{m.text}</p>{/each}
	</div>
</section>
<style>.cos-widget { width: 100%; }</style>`;

describe('verifyUi undeclared visual fixture prop check (ChiefOfStaffWidget 101030)', () => {
	it('refuses a component when plan fixtureProps include a prop not declared in $props(), naming the prop', () => {
		const issues = verifyUi(
			planWithExtraFixtureProp(true),
			JSON.stringify({ files: [{ path: COMP_PATH, content: COMPONENT_WITHOUT_SESSION }] })
		);
		expect(issues.some((i) => i.includes('Undeclared visual fixture prop "session"') && i.includes('state="populated"'))).toBe(true);
	});

	it('passes once the undeclared fixture prop is removed from fixtureProps', () => {
		const issues = verifyUi(
			planWithExtraFixtureProp(false),
			JSON.stringify({ files: [{ path: COMP_PATH, content: COMPONENT_WITHOUT_SESSION }] })
		);
		expect(issues).toEqual([]);
	});
});
