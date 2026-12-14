import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import {
	buildSignedVisualFixture,
	uiVisualFixtureProps
} from '../src/commands/development-tooling/factory-command/factoryRunUiVisualFixture';
import { uiPartMount } from '../src/commands/development-tooling/factory-command/factoryRunUiFixtureMount';
import { runUiVisualRepairLoop } from '../src/commands/development-tooling/factory-command/factoryRunUiRepairLoop';

test('buildSignedVisualFixture + uiVisualFixtureProps accept ChiefOfStaffWidget 024053 reach states and report state+path on malformed fixtures', () => {
	const planPath = 'output/ember/opus/builds/024053/ChiefOfStaffWidget/ui-wiring.json';
	const planSha256 = 'a'.repeat(64);
	const part = 'ChiefOfStaffWidget';
	const target = 'packages/reports/src/built/components/ChiefOfStaffWidget.svelte';

	// Replays every applicable state (including reach states typing/sending/sent/failed) from 024053 if present, else inline fixture
	const states: Array<{ name: string; fixtureProps?: Record<string, Record<string, unknown>>; reach?: unknown; notApplicable?: string }> =
		existsSync(planPath)
			? (JSON.parse(readFileSync(planPath, 'utf8')).states ?? [])
			: [
					{
						name: 'typing',
						fixtureProps: { [target]: { open: true } },
						reach: {
							clicks: [{ selector: 'textarea#chief-input', fill: 'Status update?' }],
							expectedActionCalls: 0,
							expectDisabledBefore: ['button.send'],
							expectValuesAfter: [{ selector: 'textarea#chief-input', value: 'Status update?' }]
						}
					}
				];

	let testedReachStates = 0;
	for (const entry of states) {
		if (entry.notApplicable || !entry.fixtureProps) continue;
		const props = entry.fixtureProps[target] ?? Object.values(entry.fixtureProps)[0] ?? {};
		const visualFixture = buildSignedVisualFixture({
			part,
			target,
			state: entry.name,
			planSha256,
			props,
			entry
		});
		if (entry.reach) testedReachStates += 1;
		const verified = uiVisualFixtureProps({
			part,
			target,
			planSha256,
			state: entry.name,
			visualFixture
		});
		expect(verified).toEqual(props);
	}
	expect(testedReachStates).toBeGreaterThanOrEqual(1);

	// Malformed visual fixture MUST include state and zod path in error text
	expect(() =>
		uiVisualFixtureProps({
			part,
			target,
			planSha256,
			state: 'sending',
			visualFixture: {
				planSha256,
				designBindingSha256: 'b'.repeat(64),
				visualFixtureSha256: 'c'.repeat(64),
				part,
				target,
				state: 'sending',
				props: {},
				unexpectedExtraKey: true
			}
		})
	).toThrow(/Malformed visual fixture \(state="sending", path="root":/);
});

test('deterministic Malformed visual fixture stops immediately without burning 3 retries or model rounds', async () => {
	let stepCalls = 0;
	const res = await runUiVisualRepairLoop({
		triggerStep: 'run-test-factory',
		initialError:
			'PART_REVIEW_FAILED: UI part verification failed [stage=remote-runner]: (step=run-remote exit=1 stderr=UI part remote failed [stage=render]: Malformed visual fixture (state="typing", path="root": Unrecognized key))',
		bag: { 'ui-part-code': '{"files":[]}' },
		runStep: async () => {
			stepCalls += 1;
			return { failed: true };
		}
	});
	expect(res.recovered).toBe(false);
	expect(stepCalls).toBe(0);
	expect(res.rounds).toEqual([]);
});

test('imported .types props with = null default accept null in empty state while non-null defaults still reject null', async () => {
	const planSha256 = 'a'.repeat(64);
	const target = 'packages/reports/src/built/pages/HubNeedsYouAnswerPage.svelte';
	const source = `<script lang="ts">
import type { HubNeedsYouAnswerPageProps } from './HubNeedsYouAnswerPage.types';
let { ask = null, label = '' }: HubNeedsYouAnswerPageProps = $props();
</script>
<main>{#if ask}{ask.title}{:else}{label}{/if}</main>`;

	const okFixture = buildSignedVisualFixture({
		part: 'HubNeedsYouAnswerPage',
		target,
		state: 'empty',
		planSha256,
		props: { ask: null, label: '' },
		entry: { name: 'empty' }
	});
	await expect(
		uiPartMount(
			{
				part: 'HubNeedsYouAnswerPage',
				target,
				planSha256,
				state: 'empty',
				visualFixture: okFixture
			},
			target,
			source
		)
	).resolves.toMatchObject({ fixture: true });

	const badFixture = buildSignedVisualFixture({
		part: 'HubNeedsYouAnswerPage',
		target,
		state: 'empty',
		planSha256,
		props: { ask: null, label: null },
		entry: { name: 'empty' }
	});
	await expect(
		uiPartMount(
			{
				part: 'HubNeedsYouAnswerPage',
				target,
				planSha256,
				state: 'empty',
				visualFixture: badFixture
			},
			target,
			source
		)
	).rejects.toThrow(/Visual fixture prop type mismatch.*prop="label".*received="null"/);
});
