import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'svelte/compiler';
import { checkBoundFieldLiterals } from '../src/commands/development-tooling/factory-command/uiWiringShellFieldLiterals';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';

const FORM_PATH = 'packages/reports/src/built/components/AskAnswerForm.svelte';

const BINDINGS = [
	{
		kind: 'field',
		selector: 'ul.ask-options, ul.ny-answer-grid, [role="radio"], button[data-action="selectOther"], textarea#ny-free-text',
		component: FORM_PATH,
		prop: 'options'
	},
	{
		kind: 'field',
		selector: 'div#ny-confirm, .ask-confirm, button[data-action="confirmSubmit"]',
		component: FORM_PATH,
		prop: 'confirm'
	}
];

describe('checkBoundFieldLiterals fixed action buttons vs literal option labels', () => {
	it('allows fixed labels on button[data-action="selectOther"] ("Other / reply") and button[data-action="confirmSubmit"] ("Confirm")', () => {
		const src = `<script lang="ts">let { options = [], confirm = null }: { options?: Array<{ label: string }>; confirm?: string | null } = $props();</script>
		<ul class="ask-options">
			{#each options as opt (opt.label)}
				<li><button type="button" role="radio">{opt.label}</button></li>
			{/each}
			<li><button type="button" data-action="selectOther">Other / reply</button></li>
		</ul>
		{#if confirm}
			<div id="ny-confirm" class="ask-confirm">
				<span>This starts a {confirm}.</span>
				<button type="button" data-action="confirmSubmit">Confirm</button>
			</div>
		{/if}`;
		const issues: string[] = [];
		checkBoundFieldLiterals(parse(src, { modern: true }).fragment, BINDINGS, FORM_PATH, issues);
		expect(issues).toEqual([]);
	});

	it('counter-test: still refuses a literal option label written into a radio button or options list', () => {
		const src = `<script lang="ts">let { options = [] }: { options?: Array<{ label: string }> } = $props();</script>
		<ul class="ask-options">
			<li><button type="button" role="radio">Approve plan</button></li>
		</ul>`;
		const issues: string[] = [];
		checkBoundFieldLiterals(parse(src, { modern: true }).fragment, BINDINGS, FORM_PATH, issues);
		expect(issues.some((i) => i.includes('Bound field "options"') && i.includes('Approve plan'))).toBe(true);
	});

	it('passes NeedsYouAnswer 100240 through verifyUi with 0 issues', () => {
		const buildDir = join(process.cwd(), 'output/ember/opus/builds/100240/NeedsYouAnswer');
		if (!existsSync(join(buildDir, 'run-receipt.json'))) return;
		const receipt = JSON.parse(readFileSync(join(buildDir, 'run-receipt.json'), 'utf8'));
		const modAct = [...(receipt.actions ?? [])].reverse().find((a: any) => a.stepId === 'run-module-unit-tests' && a.request?.part);
		const partRaw = typeof modAct.request.part === 'string' ? modAct.request.part : JSON.stringify(modAct.request.part);
		const pin = JSON.parse(readFileSync(join(process.cwd(), 'output/ember/opus/pins/NeedsYouAnswer.input.json'), 'utf8'));
		const issues = verifyUi(
			{ ...pin.approvedPlan.uiWiring, issues: [] },
			partRaw,
			undefined,
			undefined,
			new Set(['packages/reports/src/built/components/PageHeading.svelte'])
		);
		expect(issues).toEqual([]);
	});
});
