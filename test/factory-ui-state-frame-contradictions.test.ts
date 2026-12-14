import { describe, expect, it } from 'vitest';
import { mountData } from '../src/commands/development-tooling/factory-command/factoryRunUiFixtureMountData';
import { eyeReviewGuidance } from '../src/commands/development-tooling/factory-command/factoryRunUiPrompt';
import { deriveComponentSlotMaps } from '../src/commands/development-tooling/factory-command/uiWiringSlotMap';

describe('HubPageStateFrame & general wrapper/judge contradictions', () => {
	it('derives main h2 (not h1) for HubPageStateFrame and normalizes stale non-page h1 slots in eyeReviewGuidance while keeping page h1 intact', () => {
		const maps = deriveComponentSlotMaps('HubPageStateFrame', [], []);
		const titleSlot = maps[0]?.slots.find((s) => s.kind === 'title');
		expect(titleSlot?.selector).toBe('main h2');

		// Even if an older pin still carries "main h1" on a non-page component, eyeReviewGuidance rewrites it to h2
		const guidance = eyeReviewGuidance('test-part-and-eye-review', {
			approvedPlan: {
				uiWiring: {
					slotMaps: [
						{
							component: 'packages/reports/src/built/components/HubPageStateFrame.svelte',
							containerSelector: 'main',
							slots: [{ selector: 'main h1', kind: 'title', source: 'title' }]
						},
						{
							component: 'packages/reports/src/built/pages/HubTaskDetailPage.svelte',
							containerSelector: 'main',
							slots: [{ selector: 'main h1', kind: 'title', source: 'title' }]
						}
					]
				}
			}
		});
		expect(guidance).toContain('Non-page heading rule');
		expect(guidance).toContain('HubPageStateFrame.svelte');
		expect(guidance).toContain('main h2');
		// Page h1 stays intact
		expect(guidance).toMatch(/HubTaskDetailPage\.svelte[\s\S]*main h1/);
		// Non-page component section does not ask for main h1
		const frameBlock = guidance.slice(
			guidance.indexOf('HubPageStateFrame.svelte'),
			guidance.indexOf('HubTaskDetailPage.svelte')
		);
		expect(frameBlock).not.toContain('main h1');
	});

	it('tells the eye judge per state which fixtureProps are filled vs absent/null so inactive optional/error slots are not demanded', () => {
		const guidance = eyeReviewGuidance('test-part-and-eye-review', {
			state: 'populated',
			approvedPlan: {
				uiWiring: {
					slotMaps: deriveComponentSlotMaps('HubPageStateFrame', [], []),
					states: [
						{
							name: 'populated',
							shows: 'Renders ONLY the route children (NO frame heading; child page owns its PageHeading)',
							fixtureProps: {
								'packages/reports/src/built/components/HubPageStateFrame.svelte': {
									title: 'Home',
									status: 'ready',
									hasData: true,
									errorMessage: null,
									retrying: false
								}
							}
						}
					]
				}
			}
		});
		expect(guidance).toContain('Captured state "populated" fixtureProps');
		expect(guidance).toContain('filled=[title="Home", status="ready", hasData=true, retrying=false]');
		expect(guidance).toContain('absent/null=[errorMessage=null]');
		expect(guidance).toContain('Absent/optional slots in "populated" (MUST NOT be demanded or reported as missing): section.card p (source=errorMessage is absent/null)');
		expect(guidance).toContain('State-fixture rule:');
	});

	it('injects neutral Page content snippet in mountData for wrapper components declaring children when omitted from fixtureProps', () => {
		const target = 'packages/reports/src/built/components/HubPageStateFrame.svelte';
		const source = `<script lang="ts">
import type { Snippet } from 'svelte';
let { title = '', status = 'ready', hasData = true, errorMessage = null, retrying = false, children }: {
  title?: string;
  status?: 'ready' | 'loading' | 'error' | 'offline';
  hasData?: boolean;
  errorMessage?: string | null;
  retrying?: boolean;
  children?: Snippet;
} = $props();
</script>
<main data-part="HubPageStateFrame">{@render children?.()}</main>`;

		const mounted = mountData(
			target,
			source,
			{ title: 'Home', status: 'ready', hasData: true, errorMessage: null, retrying: false },
			undefined,
			'populated'
		);
		expect(mounted.snippets).toContain('children');
		expect(mounted.props.children).toBe('Page content');

		// Explicit snippetText in fixture is preserved
		const explicit = mountData(
			target,
			source,
			{
				title: 'Home',
				status: 'ready',
				hasData: true,
				errorMessage: null,
				retrying: false,
				children: { snippetText: 'Custom body' }
			},
			undefined,
			'populated'
		);
		expect(explicit.snippets).toContain('children');
		expect(explicit.props.children).toBe('Custom body');
	});
});
