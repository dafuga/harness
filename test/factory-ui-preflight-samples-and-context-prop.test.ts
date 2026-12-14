import { describe, expect, it } from 'vitest';

import { runPinPreflight } from '../src/commands/development-tooling/factory-command/uiWiringPinPreflight';
import { checkChatSharedParts } from '../src/commands/development-tooling/factory-command/uiWiringChatSharedParts';

const REPO_ROOT = process.cwd();
const WIDGET_PATH = 'packages/reports/src/built/components/SampleWidget.svelte';

function makeWidgetPlan(withContextProp: boolean) {
	return {
		version: 1,
		target: 'SampleWidget',
		kind: 'component' as const,
		inventory: [
			{ kind: 'field' as const, selector: 'p.sw-title', label: 'Title' },
			{ kind: 'action' as const, selector: 'button.sw-send', label: 'Send' }
		],
		bindings: [
			{
				kind: 'field' as const,
				selector: 'p.sw-title',
				label: 'Title',
				component: WIDGET_PATH,
				prop: 'title',
				factory: 'ui-local',
				step: 'read-title',
				port: 'title',
				module: 'output/built-factories/ui-local/steps/read-title/read-title.ts',
				moduleSha256: null,
				definitionSha256: null
			},
			{
				kind: 'action' as const,
				selector: 'button.sw-send',
				label: 'Send',
				component: WIDGET_PATH,
				prop: 'onSend',
				factory: 'ui-local',
				step: 'send-item',
				port: 'onSend',
				module: 'output/built-factories/ui-local/steps/send-item/send-item.ts',
				moduleSha256: null,
				definitionSha256: null
			}
		],
		...(withContextProp
			? {
					contextProps: [
						{
							component: WIDGET_PATH,
							prop: 'session',
							reason: 'Author name for own entries'
						}
					]
				}
			: {}),
		states: [
			{
				name: 'populated',
				when: 'title is provided',
				shows: 'title and send button',
				fixtureProps: {
					[WIDGET_PATH]: {
						title: 'Sample heading',
						session: { actor: 'Sam Example' }
					}
				}
			}
		],
		issues: []
	};
}

const SAMPLE_WIDGET_MINIMAL = `<script lang="ts">
	let {
		title = '',
		session = {},
		onSend = () => {}
	}: {
		title?: string;
		session?: { actor?: string };
		onSend?: () => void;
	} = $props();
</script>
<section class="sw-card" data-actor={session?.actor ?? ''}>
	<p class="sw-title" data-field="title">{title}</p>
	<button type="button" class="sw-send" data-action="onSend" onclick={onSend}>Send</button>
</section>
<style>
	.sw-card { display: flex; flex-direction: column; gap: 12px; }
</style>`;

describe('runPinPreflight minimal-sample gate and demanded contextProps (self-contained)', () => {
	it('refuses a pin when requireMinimalSample is set and no sample is provided', async () => {
		const res = await runPinPreflight({
			root: REPO_ROOT,
			page: 'SampleWidget',
			approvedPlan: { uiWiring: makeWidgetPlan(true) },
			requireMinimalSample: true
		});
		expect(res.ok).toBe(false);
		expect(res.issues.some((i) => i.includes('Missing minimal correct sample for pin "SampleWidget"'))).toBe(true);
	});

	it('refuses undemanded fixtureProp "session" until declared in contextProps, then passes every check', async () => {
		const minimalSample = { files: [{ path: WIDGET_PATH, content: SAMPLE_WIDGET_MINIMAL }] };

		const red = await runPinPreflight({
			root: REPO_ROOT,
			page: 'SampleWidget',
			approvedPlan: { uiWiring: makeWidgetPlan(false) },
			minimalSample,
			requireMinimalSample: true
		});
		expect(red.ok).toBe(false);
		expect(red.issues.some((i) => i.includes('Undemanded fixtureProp "session"'))).toBe(true);

		const green = await runPinPreflight({
			root: REPO_ROOT,
			page: 'SampleWidget',
			approvedPlan: { uiWiring: makeWidgetPlan(true) },
			minimalSample,
			requireMinimalSample: true
		});
		expect(green.issues).toEqual([]);
		expect(green.ok).toBe(true);
	});

	it('checkChatSharedParts handles object entries in plan.components without throwing', () => {
		expect(() =>
			checkChatSharedParts(
				'packages/reports/src/built/components/DraftReplyCard.svelte',
				'<div>sample</div>',
				{ components: [{ component: 'packages/reports/src/built/components/ActionButton.svelte' }] }
			)
		).not.toThrow();
	});
});
