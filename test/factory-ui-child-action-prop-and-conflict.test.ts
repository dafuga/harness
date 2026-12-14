import { describe, expect, it } from 'vitest';

import { repairUiCode } from '../src/commands/development-tooling/factory-command/factoryRunUiPrompt';
import { sourceBindings } from '../src/commands/development-tooling/factory-command/uiWiringSourceBindings';
import type { UiWiringPlan } from '../src/commands/development-tooling/factory-command/uiWiringSource.types';

const PAGE_PATH = 'packages/reports/src/built/pages/HubScheduledPage.svelte';
const CAL_PATH = 'packages/reports/src/built/components/ScheduledCalendar.svelte';
const CARD_PATH = 'packages/reports/src/built/components/ScheduledCard.svelte';

function makeSamplePlan(): UiWiringPlan {
	return {
		version: 1,
		target: 'HubScheduledPage',
		kind: 'page',
		inventory: [
			{ kind: 'action', selector: 'button.cal-item', label: 'Select run' },
			{ kind: 'action', selector: 'button.card-chat', label: 'Open chat' }
		],
		bindings: [
			{
				kind: 'action',
				selector: 'button.cal-item',
				label: 'Select run',
				component: CAL_PATH,
				prop: 'selectRun',
				factory: 'ui-local',
				step: 'select-run',
				port: 'selectRun',
				module: 'output/built-factories/ui-local/steps/select-run/select-run.ts',
				moduleSha256: null,
				definitionSha256: null
			},
			{
				kind: 'action',
				selector: 'button.card-chat',
				label: 'Open chat',
				component: CARD_PATH,
				prop: 'openChat',
				factory: 'ui-local',
				step: 'open-chat',
				port: 'openChat',
				module: 'output/built-factories/ui-local/steps/open-chat/open-chat.ts',
				moduleSha256: null,
				definitionSha256: null
			}
		],
		states: [
			{
				name: 'populated',
				when: 'sample runs exist',
				shows: 'calendar and card',
				reach: { clicks: [{ selector: 'button.cal-item' }] }
			}
		],
		issues: []
	};
}

describe('Rule A vs Rule B child action forwarding (self-contained)', () => {
	it('accepts a page declaring and forwarding child actions via local handlers with 0 Rule A/B findings', () => {
		const plan = makeSamplePlan();
		const src = `<script lang="ts">
			import ScheduledCalendar from '../components/ScheduledCalendar.svelte';
			import ScheduledCard from '../components/ScheduledCard.svelte';
			let { selectRun = () => {}, openChat = () => {} }: { selectRun?: (id: string) => void; openChat?: (id: string) => void } = $props();
			let selectedId = $state<string | null>(null);
			function handleSelectRun(id: string) { selectedId = id; selectRun(id); }
			function handleOpenChat(id: string) { openChat(id); }
		</script>
		<main>
			<ScheduledCalendar selectRun={handleSelectRun} />
			{#if selectedId}<ScheduledCard openChat={handleOpenChat} />{/if}
		</main>`;
		const issues = sourceBindings(src, new Set<string>(), new Map<string, string[]>(), { path: PAGE_PATH, plan });
		const ab = issues.filter((i) => i.includes('Unmapped prop') || i.includes('with planned action'));
		expect(ab).toEqual([]);
	});

	it('triggers Rule A when a page renders a child with a planned action without declaring it in $props()', () => {
		const plan = makeSamplePlan();
		const src = `<script lang="ts">
			import ScheduledCalendar from '../components/ScheduledCalendar.svelte';
			import ScheduledCard from '../components/ScheduledCard.svelte';
			let {}: Record<string, never> = $props();
			function handleSelectRun(_id: string) {}
		</script>
		<main>
			<ScheduledCalendar selectRun={handleSelectRun} />
			<ScheduledCard />
		</main>`;
		const issues = sourceBindings(src, new Set<string>(), new Map<string, string[]>(), { path: PAGE_PATH, plan });
		expect(issues.some((i) => i.includes('Page renders <ScheduledCalendar> with planned action "selectRun"'))).toBe(true);
		expect(issues.some((i) => i.includes('Page renders <ScheduledCard> with planned action "openChat"'))).toBe(true);
	});

	it('refuses an invented prop and refuses selectRun declared but not passed to ScheduledCalendar', () => {
		const plan = makeSamplePlan();
		const inventedSrc = `<script lang="ts">
			import ScheduledCalendar from '../components/ScheduledCalendar.svelte';
			import ScheduledCard from '../components/ScheduledCard.svelte';
			let { selectRun = () => {}, openChat = () => {}, inventedExtra = () => {} }: Record<string, any> = $props();
		</script>
		<main>
			<ScheduledCalendar selectRun={selectRun} />
			<ScheduledCard openChat={openChat} />
		</main>`;
		const inventedIssues = sourceBindings(inventedSrc, new Set<string>(), new Map<string, string[]>(), { path: PAGE_PATH, plan });
		expect(inventedIssues.some((i) => i.includes('Unmapped prop inventedExtra'))).toBe(true);

		const unpassedSrc = `<script lang="ts">
			import ScheduledCalendar from '../components/ScheduledCalendar.svelte';
			import ScheduledCard from '../components/ScheduledCard.svelte';
			let { selectRun = () => {}, openChat = () => {} }: Record<string, any> = $props();
			let selectedId = $state<string | null>(null);
			function handleSelectRun(id: string) { selectedId = id; }
		</script>
		<main>
			<ScheduledCalendar selectRun={handleSelectRun} />
			<ScheduledCard openChat={openChat} />
		</main>`;
		const unpassedIssues = sourceBindings(unpassedSrc, new Set<string>(), new Map<string, string[]>(), { path: PAGE_PATH, plan });
		expect(
			unpassedIssues.some(
				(i) => i.includes('Unmapped prop selectRun') && i.includes('declared in $props() but not passed to <ScheduledCalendar>')
			)
		).toBe(true);

		const wrongChildSrc = `<script lang="ts">
			import ScheduledCalendar from '../components/ScheduledCalendar.svelte';
			import ScheduledCard from '../components/ScheduledCard.svelte';
			let { selectRun = () => {}, openChat = () => {} }: Record<string, any> = $props();
		</script>
		<main>
			<ScheduledCalendar />
			<ScheduledCard openChat={openChat} selectRun={selectRun} />
		</main>`;
		const wrongChildIssues = sourceBindings(wrongChildSrc, new Set<string>(), new Map<string, string[]>(), { path: PAGE_PATH, plan });
		expect(wrongChildIssues.some((i) => i.includes('Unmapped prop selectRun'))).toBe(true);
	});
});

describe('repairUiCode alternating rule conflict circuit breaker', () => {
	it('stops after the 3rd attempt on alternating A, B, A findings with status "rule conflict" and both sets', async () => {
		const setA = ['HubSamplePage.svelte — Page renders <SampleCalendar> with planned action "selectRun"'];
		const setB = ['HubSamplePage.svelte — Unmapped prop selectRun'];
		const promptsSeen: string[] = [];
		let calls = 0;

		const res = await repairUiCode(
			'base prompt',
			async (prompt, attempt) => {
				promptsSeen.push(prompt);
				calls++;
				return {
					output: { 'ui-part-code': `{"attempt":${attempt}}` },
					issues: attempt % 2 === 0 ? setA : setB
				};
			},
			5,
			6
		);

		expect(calls).toBe(3);
		expect(res.status).toBe('rule conflict');
		expect(res.ruleConflict).toEqual({ setA, setB });
		expect(res.repairAttempts).toHaveLength(3);
		expect(res.repairAttempts[2]?.error).toContain('rule conflict');
		expect(promptsSeen[1]).toContain('ONLY if the plan does not name that prop as an action of a child part');
	});
});
