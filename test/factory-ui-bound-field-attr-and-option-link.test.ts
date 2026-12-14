import { describe, expect, it } from 'vitest';
import { parse } from 'svelte/compiler';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkBoundFieldLiterals } from '../src/commands/development-tooling/factory-command/uiWiringShellFieldLiterals';
import { sourceBindings } from '../src/commands/development-tooling/factory-command/uiWiringSourceBindings';
import { taskDetailRules } from '../src/commands/development-tooling/factory-command/uiWiringRunTargetRules';
import { wiring } from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import type { UiWiringPlan } from '../src/commands/development-tooling/factory-command/uiWiringSource.types';

const COS_PATH = 'packages/reports/src/built/components/ChiefOfStaffWidget.svelte';
const FORM_PATH = 'packages/reports/src/built/components/AskAnswerForm.svelte';

describe('checkBoundFieldLiterals attribute selectors & flag fields', () => {
	const bindings = [
		{ kind: 'field', selector: 'div.cos-status-banner[data-status="loading"]', component: COS_PATH, prop: 'loading' },
		{ kind: 'field', selector: 'div.cos-status-banner[data-status="error"]', component: COS_PATH, prop: 'loadError' },
		{ kind: 'field', selector: 'div.cos-status-banner[data-status="sample"]', component: COS_PATH, prop: 'sampleMode' }
	];

	it('respects [attr="val"] selectors and allows fixed text on flag fields (loading, sampleMode)', () => {
		const src = `<script lang="ts">
let { loading = false, loadError = null, sampleMode = false }: { loading?: boolean; loadError?: string | null; sampleMode?: boolean } = $props();
</script>
{#if loading}
	<div class="cos-status-banner" data-status="loading">Loading Chief of Staff…</div>
{/if}
{#if sampleMode}
	<div class="cos-status-banner" data-status="sample">Sample mode: nothing was sent.</div>
{/if}
{#if loadError}
	<div class="cos-status-banner" data-status="error"><span>{loadError}</span><button type="button">Try again</button></div>
{/if}
<div class="cos-status-banner" data-status="unconfirmed">Message delivery could not be confirmed.</div>`;
		const doc = parse(src, { modern: true });
		const issues: string[] = [];
		checkBoundFieldLiterals(doc.fragment, bindings, COS_PATH, issues);
		expect(issues).toEqual([]);
	});

	it('still refuses a real data field (loadError) rendering static literal text on its matching [data-status="error"] banner', () => {
		const src = `<script lang="ts">
let { loadError = null }: { loadError?: string | null } = $props();
</script>
<div class="cos-status-banner" data-status="error">Hardcoded error message</div>`;
		const doc = parse(src, { modern: true });
		const issues: string[] = [];
		checkBoundFieldLiterals(doc.fragment, bindings, COS_PATH, issues);
		expect(issues).toHaveLength(1);
		expect(issues[0]).toContain('Bound field "loadError"');
	});

	it('treats dynamic attribute values (data-status={status}) as a possible match so static literals are never bypassed', () => {
		const src = `<script lang="ts">
let { loadError = null, status = 'error' }: { loadError?: string | null; status?: string } = $props();
</script>
<div class="cos-status-banner" data-status={status}>Hardcoded error message</div>`;
		const doc = parse(src, { modern: true });
		const issues: string[] = [];
		checkBoundFieldLiterals(doc.fragment, bindings, COS_PATH, issues);
		expect(issues).toHaveLength(1);
		expect(issues[0]).toContain('Bound field "loadError"');
	});

	it('infers boolean flag fields from plan.states (even for unseen flag names) while keeping string fields strict', () => {
		const customBindings = [
			{ kind: 'field', selector: 'div.notice[data-kind="maint"]', component: COS_PATH, prop: 'isMaintenanceMode' },
			{ kind: 'field', selector: 'div.notice[data-kind="msg"]', component: COS_PATH, prop: 'bannerMessage' }
		];
		const states = [
			{ fixtureProps: { [COS_PATH]: { isMaintenanceMode: true, bannerMessage: 'Service paused' } } },
			{ fixtureProps: { [COS_PATH]: { isMaintenanceMode: false, bannerMessage: null } } }
		];
		const src = `<script lang="ts">
let { isMaintenanceMode = false, bannerMessage = null }: { isMaintenanceMode?: boolean; bannerMessage?: string | null } = $props();
</script>
<div class="notice" data-kind="maint">Maintenance in progress.</div>
<div class="notice" data-kind="msg">Hardcoded message</div>`;
		const doc = parse(src, { modern: true });
		const issues: string[] = [];
		checkBoundFieldLiterals(doc.fragment, customBindings, COS_PATH, issues, states);
		expect(issues).toHaveLength(1);
		expect(issues[0]).toContain('Bound field "bannerMessage"');
		expect(issues.some((i) => i.includes('isMaintenanceMode'))).toBe(false);
	});

	it('catches missing planned field loudly in sourceBindings (never silent when no element wires the field)', () => {
		const plan = wiring.parse({
			version: 1,
			target: 'ChiefOfStaffWidget',
			kind: 'component',
			inventory: [{ kind: 'field', selector: 'div.cos-status-banner[data-status="error"]', label: 'Load error' }],
			bindings: [
				{
					kind: 'field',
					selector: 'div.cos-status-banner[data-status="error"]',
					label: 'Load error',
					component: COS_PATH,
					prop: 'loadError',
					factory: 'ui-local',
					step: 'loadError',
					port: 'loadError',
					apiRequest: 'local only',
					module: 'output/built-factories/ui-local/steps/loadError/loadError.ts',
					moduleSha256: null,
					definitionSha256: null
				}
			],
			components: [{ component: COS_PATH, actions: [], fields: ['loadError -> ui-local.loadError'], missingFactories: [] }],
			views: [],
			states: [{ name: 'error', when: 'err', shows: 'err', fixtureProps: { [COS_PATH]: { loadError: 'Failed' } } }],
			issues: []
		});
		const src = `<script lang="ts">
let { loadError = null, session = null }: { loadError?: string | null; session?: { actor?: string | null } | null } = $props();
</script>
<div data-part="ChiefOfStaffWidget"><div class="cos-status-banner" data-status="other">Static</div></div>`;
		const issues = sourceBindings(src, new Set(['field loadError']), new Map(), { path: COS_PATH, plan });
		expect(issues).toContain('Missing field loadError');
		expect(issues.some((i) => i.includes('Unmapped prop session'))).toBe(false);
	});
});

describe('AskAnswerForm sibling option link vs forbidden onclick on <a>', () => {
	function optionPlan(): UiWiringPlan {
		return wiring.parse({
			version: 1,
			target: 'HubNeedsYouAnswerPage',
			kind: 'page',
			inventory: [{ kind: 'field', selector: 'ul.ask-options', label: 'Options' }],
			bindings: [
				{
					kind: 'field',
					selector: 'ul.ask-options',
					label: 'Options',
					component: FORM_PATH,
					prop: 'options',
					factory: 'ReadOpenAsks',
					step: 'read-open-asks',
					port: 'asks',
					apiRequest: 'GET /api/needs-you',
					module: 'output/built-factories/ReadOpenAsks/steps/read-open-asks/read-open-asks.ts',
					moduleSha256: null,
					definitionSha256: null
				}
			],
			components: [
				{ component: FORM_PATH, actions: [], fields: ['options -> ReadOpenAsks.read-open-asks'], missingFactories: [] }
			],
			views: [],
			states: [
				{
					name: 'populated',
					when: 'loaded',
					shows: 'options',
					fixtureProps: { [FORM_PATH]: { options: [{ label: 'Approve', effect: 'See https://example.test' }] } }
				}
			],
			issues: []
		});
	}

	it('allows link as a sibling next to radio <button> inside <li> and refuses onclick on <a>', () => {
		const plan = optionPlan();
		const expected = new Set(['field options']);
		const routes = new Map<string, string[]>();
		const parentPassedProps = new Set(['selected', 'onSelect']);

		const siblingOk = `<script lang="ts">
import { linkSegments } from '$reports/utils/strings/linkSegments';
let { options = [], selected = null, onSelect = () => {} }: { options?: { label: string; effect?: string }[]; selected?: number | null; onSelect?: (i: number) => void } = $props();
</script>
<div data-part="AskAnswerForm">
	<ul class="ask-options" role="radiogroup" data-field="options">
		{#each options as opt, i}
			<li>
				<button type="button" role="radio" aria-checked={selected === i} onclick={() => onSelect(i)}>{opt.label}</button>
				{#if opt.effect}
					<p>{#each linkSegments(opt.effect) as seg}{#if seg.href}<a href={seg.href} target="_blank" rel="noopener noreferrer">{seg.text}</a>{:else}{seg.text}{/if}{/each}</p>
				{/if}
			</li>
		{/each}
	</ul>
</div>`;
		expect(sourceBindings(siblingOk, expected, routes, { path: FORM_PATH, plan, parentPassedProps })).toEqual([]);

		const withOnclickOnAnchor = siblingOk.replace(
			'rel="noopener noreferrer">{seg.text}</a>',
			'rel="noopener noreferrer" onclick={(e) => e.stopPropagation()}>{seg.text}</a>'
		);
		const badIssues = sourceBindings(withOnclickOnAnchor, expected, routes, { path: FORM_PATH, plan, parentPassedProps });
		expect(badIssues.some((i) => i.includes('onclick'))).toBe(true);
	});
});

describe('ChiefOfStaffWidget v7 no-polling live statuses', () => {
	it('documents no polling, live statuses (sending/sent/refused/unconfirmed/notSent), repliesNotShown, updateApp, and updatePage', () => {
		const rules = taskDetailRules('ChiefOfStaffWidget');
		for (const needle of [
			'NO polling',
			'notSent',
			'Replies are not shown here yet.',
			'NEVER resends automatically by itself',
			'Update the Harness app on your Mac',
			'Reload this page to get the latest Hub.'
		]) {
			expect(rules, `missing rule: ${needle}`).toContain(needle);
		}
		const req = readFileSync(join(process.cwd(), 'output/ember/opus/findings/ChiefOfStaffWidget-requirements.txt'), 'utf8');
		expect(req).toContain('notSent');
		expect(req).toContain('Replies are not shown here yet.');
		expect(req).toContain('Update the Harness app on your Mac');
		expect(req).toContain('Reload this page to get the latest Hub.');
	});
});
