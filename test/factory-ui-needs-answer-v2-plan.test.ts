import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sourceBindings } from '../src/commands/development-tooling/factory-command/uiWiringSourceBindings';
import { needsAnswerCanonicalReach, needsCommandPromptText } from '../src/commands/development-tooling/factory-command/uiWiringNeedsStates';
import { buildNeedsAnswerExtraStates } from '../src/commands/development-tooling/factory-command/uiWiringNeedsExtraStates';
import { taskDetailRules } from '../src/commands/development-tooling/factory-command/uiWiringRunTargetRules';
import { wiring } from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import type { UiWiringPlan } from '../src/commands/development-tooling/factory-command/uiWiringSource.types';

const ROOT = process.cwd();

function minimalFormPlan(): UiWiringPlan {
	return wiring.parse({
		version: 1,
		target: 'HubNeedsYouAnswerPage',
		kind: 'page',
		inventory: [
			{ kind: 'field', selector: 'p.ask-question', label: 'Question' }
		],
		bindings: [
			{
				kind: 'field',
				selector: 'p.ask-question',
				label: 'Question',
				component: 'packages/reports/src/built/components/AskAnswerForm.svelte',
				prop: 'question',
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
			{
				component: 'packages/reports/src/built/components/AskAnswerForm.svelte',
				actions: [],
				fields: ['question -> ReadOpenAsks.read-open-asks'],
				missingFactories: []
			}
		],
		views: [],
		states: [
			{
				name: 'populated',
				when: 'ask loaded',
				shows: 'question',
				fixtureProps: {
					'packages/reports/src/built/components/AskAnswerForm.svelte': { question: 'See https://example.test' }
				}
			}
		],
		issues: []
	});
}

describe('NeedsYouAnswer / AskAnswerForm v13.1 plan & linkSegments guard', () => {
	it('allows linkSegments external http/https anchors with target="_blank" and rel="noopener noreferrer", and refuses unsafe anchors', () => {
		const plan = minimalFormPlan();
		const path = 'packages/reports/src/built/components/AskAnswerForm.svelte';
		const expected = new Set(['field question']);
		const routes = new Map<string, string[]>();

		const validSrc = `<script lang="ts">
import { linkSegments } from '$reports/utils/strings/linkSegments';
let { question = '' }: { question?: string } = $props();
</script>
<div data-part="AskAnswerForm">
	<p class="ask-question" data-field="question">
		{#each linkSegments(question) as seg}
			{#if seg.href}<a href={seg.href} target="_blank" rel="noopener noreferrer">{seg.text}</a>{:else}{seg.text}{/if}
		{/each}
	</p>
</div>`;
		expect(sourceBindings(validSrc, expected, routes, { path, plan })).toEqual([]);

		const missingRelSrc = validSrc.replace(' rel="noopener noreferrer"', '');
		const missingRelIssues = sourceBindings(missingRelSrc, expected, routes, { path, plan });
		expect(missingRelIssues.some((i) => i.includes('Unsafe plain route on a'))).toBe(true);

		const literalJsSrc = validSrc.replace('href={seg.href}', 'href="javascript:alert(1)"');
		const literalJsIssues = sourceBindings(literalJsSrc, expected, routes, { path, plan });
		expect(literalJsIssues.some((i) => i.includes('Unsafe plain route on a'))).toBe(true);
	});

	it('includes all binding AskAnswerFormProps, 5 visual/interaction conditions, and 6 new states in prompt & helpers', () => {
		const rules = taskDetailRules('HubNeedsYouAnswerPage');
		const prompt = needsCommandPromptText();
		for (const needle of [
			'freeText?: string',
			'onFreeTextChange?: (text: string) => void',
			'focusFreeText?: boolean',
			'onSubmit?: () => void',
			'onConfirm?: () => void',
			'onCancelConfirm?: () => void',
			'What should change?',
			'linkSegments',
			'Other / reply',
			'no blue except links'
		]) {
			expect(rules, `target rules missing: ${needle}`).toContain(needle);
		}
		expect(prompt).toContain('What should change?');
		expect(prompt).toContain('linkSegments');

		const extra = buildNeedsAnswerExtraStates(
			{ 'packages/reports/src/built/pages/HubNeedsYouAnswerPage.svelte': { sampleMode: false, ask: {} } },
			'packages/reports/src/built/pages/HubNeedsYouAnswerPage.svelte'
		);
		expect(extra.map((s) => s.name)).toEqual([
			'sampleSent',
			'otherOpen',
			'otherTyped',
			'otherConfirming',
			'otherSent',
			'requestChanges',
			'longQuestion'
		]);
		expect(needsAnswerCanonicalReach('otherSent')).toMatchObject({ expectedPayloadKeys: ['itemId', 'text'] });
		expect(needsAnswerCanonicalReach('requestChanges')).toMatchObject({ expectedPayloadKeys: ['itemId', 'text'] });

		const reqPath = join(ROOT, 'output/ember/opus/findings/NeedsYouAnswer-requirements.txt');
		const reqText = readFileSync(reqPath, 'utf8');
		expect(reqText).toContain('What should change?');
		expect(reqText).toContain('cream page background');
		expect(reqText).toContain('MUST NOT select the option');
	});
});
