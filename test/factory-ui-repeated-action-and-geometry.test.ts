import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import type { UiWiringPlan } from '../src/commands/development-tooling/factory-command/uiWiringSource.types';

const CAL_PATH = 'packages/reports/src/built/components/ScheduledCalendar.svelte';
const REJECTED_101440 = join(process.cwd(), 'output/ember/opus/builds/101440/Scheduled');

function walkFiles(dir: string, base = dir): Array<{ path: string; content: string }> {
	const out: Array<{ path: string; content: string }> = [];
	for (const ent of readdirSync(dir, { withFileTypes: true })) {
		const p = join(dir, ent.name);
		if (ent.isDirectory()) out.push(...walkFiles(p, base));
		else if (ent.name.endsWith('.svelte') || ent.name.endsWith('.css') || ent.name.endsWith('.types.ts')) {
			out.push({ path: p.slice(base.length + 1), content: readFileSync(p, 'utf8') });
		}
	}
	return out;
}

function multiViewCalendarPlan(): UiWiringPlan {
	return {
		target: 'ScheduledCalendar',
		kind: 'component',
		model: 'gemini-4-hydrogen:medium',
		issues: [],
		design: [{ viewport: 'desktop', html: '<section class="cal-board"><button class="cal-event"></button></section>', css: '.cal-board { width: 100%; }' }],
		bindings: [
			{ kind: 'field', selector: '.cal-time-body', label: 'Blocks', component: CAL_PATH, prop: 'blocks', factory: 'ui-local', step: 'blocks', port: 'blocks' },
			{ kind: 'field', selector: '.cal-agenda', label: 'Agenda', component: CAL_PATH, prop: 'agenda', factory: 'ui-local', step: 'agenda', port: 'agenda' },
			{ kind: 'field', selector: '.cal-month-grid', label: 'Month', component: CAL_PATH, prop: 'month', factory: 'ui-local', step: 'month', port: 'month' },
			{ kind: 'field', selector: '.cal-now-line', label: 'Now indicator', component: CAL_PATH, prop: 'now', factory: 'ui-local', step: 'now', port: 'now' },
			{ kind: 'action', selector: 'button.cal-event', label: 'Select run', component: CAL_PATH, prop: 'selectRun', factory: 'ui-local', step: 'selectRun', port: 'selectRun' }
		],
		states: [
			{
				name: 'populated',
				when: 'Week view',
				shows: 'Blocks, agenda, month, now line',
				fixtureProps: {
					[CAL_PATH]: {
						blocks: [{ id: 'r1', title: 'Sync', topPct: 25 }],
						agenda: [{ id: 'r1', title: 'Sync' }],
						month: [{ id: 'r1', title: 'Sync' }],
						now: { dayIndex: 0, topPct: 40 }
					}
				}
			}
		]
	} as unknown as UiWiringPlan;
}

const VALID_MULTI_VIEW_CALENDAR = `<script lang="ts">
	let {
		blocks = [],
		agenda = [],
		month = [],
		now = null,
		selectRun = () => {}
	}: {
		blocks?: Array<{ id: string; title: string; topPct: number }>;
		agenda?: Array<{ id: string; title: string }>;
		month?: Array<{ id: string; title: string }>;
		now?: { dayIndex: number; topPct: number } | null;
		selectRun?: (id: string) => void;
	} = $props();
</script>
<section class="cal-board">
	<div class="cal-time-body" data-field="blocks">
		{#if now}<span class="cal-now-line" data-field="now" style="top: {now.topPct}%" aria-hidden="true"></span>{/if}
		{#each blocks as row (row.id)}
			<button type="button" class="cal-event" data-action="selectRun" onclick={() => selectRun(row.id)}>{row.title}</button>
		{/each}
	</div>
	<div class="cal-agenda" data-field="agenda">
		{#each agenda as item (item.id)}
			<button type="button" class="cal-event" data-action="selectRun" onclick={() => selectRun(item.id)}>{item.title}</button>
		{/each}
	</div>
	<div class="cal-month-grid" data-field="month">
		{#each month as cell (cell.id)}
			<button type="button" class="cal-event" data-action="selectRun" onclick={() => selectRun(cell.id)}>{cell.title}</button>
		{/each}
	</div>
</section>
<style>.cal-board { width: 100%; }</style>`;

describe('repeated planned action + geometry style/class fields (Scheduled 101440)', () => {
	it('allows the same planned action across week/agenda/month with identical payload shape and geometry prop in style', () => {
		const issues = verifyUi(
			multiViewCalendarPlan(),
			JSON.stringify({ files: [{ path: CAL_PATH, content: VALID_MULTI_VIEW_CALENDAR }] })
		);
		expect(issues).toEqual([]);
	});

	it('refuses mismatched payload shape, truly unwired button, and static style ignoring geometry prop', () => {
		const plan = multiViewCalendarPlan();

		const mismatched = verifyUi(
			plan,
			JSON.stringify({
				files: [{ path: CAL_PATH, content: VALID_MULTI_VIEW_CALENDAR.replace('selectRun(item.id)', 'selectRun(item)') }]
			})
		);
		expect(mismatched.some((i) => i.includes('Duplicate binding action selectRun with incompatible payload shape'))).toBe(true);

		const unwiredBtn = verifyUi(
			plan,
			JSON.stringify({
				files: [
					{
						path: CAL_PATH,
						content: VALID_MULTI_VIEW_CALENDAR.replace(
							'data-action="selectRun" onclick={() => selectRun(item.id)}',
							'onclick={() => selectRun(item.id)}'
						)
					}
				]
			})
		);
		expect(unwiredBtn.some((i) => i.includes('Unwired action or hand-written handler on button'))).toBe(true);

		const staticNow = verifyUi(
			plan,
			JSON.stringify({
				files: [{ path: CAL_PATH, content: VALID_MULTI_VIEW_CALENDAR.replace('style="top: {now.topPct}%"', 'style="top: 40%"') }]
			})
		);
		expect(staticNow.some((i) => i.includes('Unwired field now'))).toBe(true);
	});

	it('verifies stored 101440/Scheduled rejected attempts 2..5: 3 and 5 pass (0 issues), 2 and 4 keep unwired-button error', () => {
		if (!existsSync(join(REJECTED_101440, 'rejected/5'))) return;
		const wiring = JSON.parse(readFileSync(join(REJECTED_101440, 'ui-wiring.json'), 'utf8'));
		const reused = new Set(['packages/reports/src/built/components/PageHeading.svelte']);

		const r2 = verifyUi({ ...wiring, issues: [] }, JSON.stringify({ files: walkFiles(join(REJECTED_101440, 'rejected/2')) }), undefined, undefined, reused);
		const r3 = verifyUi({ ...wiring, issues: [] }, JSON.stringify({ files: walkFiles(join(REJECTED_101440, 'rejected/3')) }), undefined, undefined, reused);
		const r4 = verifyUi({ ...wiring, issues: [] }, JSON.stringify({ files: walkFiles(join(REJECTED_101440, 'rejected/4')) }), undefined, undefined, reused);
		const r5 = verifyUi({ ...wiring, issues: [] }, JSON.stringify({ files: walkFiles(join(REJECTED_101440, 'rejected/5')) }), undefined, undefined, reused);

		expect(r2).toEqual(['packages/reports/src/built/components/ScheduledCalendar.svelte — Unwired action or hand-written handler on button (onclick)']);
		expect(r3).toEqual([]);
		expect(r4).toEqual(['packages/reports/src/built/components/ScheduledCalendar.svelte — Unwired action or hand-written handler on button (onclick)']);
		expect(r5).toEqual([]);
	});
});
