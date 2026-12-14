import { describe, expect, it } from 'vitest';
import {
	buildVisualRepairPrompt,
	runUiVisualRepairLoop,
	type UiVisualRepairBrief
} from '../src/commands/development-tooling/factory-command/factoryRunUiRepairLoop';
import { mergeUiBundleFiles } from '../src/commands/development-tooling/factory-command/uiWiringBundleMerge';

const PAGE_PATH = 'packages/reports/src/built/pages/HubScheduledPage.svelte';
const CARD_PATH = 'packages/reports/src/built/components/ScheduledCard.svelte';
const CAL_PATH = 'packages/reports/src/built/components/ScheduledCalendar.svelte';

const BROWSER_ERROR =
	'Eye review hard check failed (state="populated", part="ScheduledCalendar", viewport=1440x900): ' +
	'Glued words or number+word without separator on <div.cal-head-row> at 1440x900 ("Mon14 DecTue15 Dec"); ' +
	'insert an explicit space or " · " separator / Empty optional element rendered visibly (div.cal-now-line)';

const PASSING_PAGE = '<script lang="ts">let { runs = [] } = $props();</script><main data-part="HubScheduledPage">OK</main>';
const PASSING_CARD = '<script lang="ts">let { run = null } = $props();</script><section data-part="ScheduledCard">OK</section>';
const PASSING_CAL =
	'<script lang="ts">let { runs = [] } = $props();</script>' +
	'<div data-part="ScheduledCalendar"><div class="cal-head-row">Mon14 Dec</div><div class="cal-now-line"></div></div>';

const PASSING_BUNDLE = JSON.stringify({
	files: [
		{ path: PAGE_PATH, content: PASSING_PAGE },
		{ path: CARD_PATH, content: PASSING_CARD },
		{ path: CAL_PATH, content: PASSING_CAL }
	]
});

describe('visual repair preserves passing siblings and reverts to passing base on wiring regression', () => {
	it('keeps non-failing files byte-for-byte identical when model returns all 3 files during ScheduledCalendar visual repair', () => {
		const baseMap = new Map<string, string>([
			[PAGE_PATH, PASSING_PAGE],
			[CARD_PATH, PASSING_CARD],
			[CAL_PATH, PASSING_CAL]
		]);
		const preserveNonFailing = new Map<string, string>([
			[PAGE_PATH, PASSING_PAGE],
			[CARD_PATH, PASSING_CARD]
		]);
		const fixedCal = PASSING_CAL.replace('Mon14 Dec', 'Mon 14 Dec').replace('<div class="cal-now-line"></div>', '');
		const modelOutput = JSON.stringify({
			files: [
				{ path: PAGE_PATH, content: '<div>REWRITTEN_BROKEN_PAGE</div>' },
				{ path: CARD_PATH, content: '<div>REWRITTEN_BROKEN_CARD</div>' },
				{ path: CAL_PATH, content: fixedCal }
			]
		});

		const merged = mergeUiBundleFiles(baseMap, modelOutput, undefined, preserveNonFailing);
		expect(merged).not.toBeNull();
		expect(merged!.files.get(PAGE_PATH)).toBe(PASSING_PAGE);
		expect(merged!.files.get(CARD_PATH)).toBe(PASSING_CARD);
		expect(merged!.files.get(CAL_PATH)).toBe(fixedCal);
	});

	it('sends only the failing ScheduledCalendar file in the visual repair prompt and marks siblings locked', () => {
		const prompt = buildVisualRepairPrompt({
			round: 1,
			triggerStep: 'test-part-and-eye-review',
			failingPart: 'ScheduledCalendar',
			failingParts: ['ScheduledCalendar'],
			findings: BROWSER_ERROR,
			previousCode: PASSING_BUNDLE,
			effort: 'medium'
		});
		expect(prompt).toContain(`Unchanged passing files (LOCKED byte-for-byte`);
		expect(prompt).toContain(PAGE_PATH);
		expect(prompt).toContain(CARD_PATH);
		expect(prompt).toContain(`--- ${CAL_PATH} ---`);
		expect(prompt).toContain(PASSING_CAL);
		expect(prompt).not.toContain(PASSING_PAGE);
		expect(prompt).not.toContain(PASSING_CARD);
	});

	it('reverts to the passing base and resends ONLY the browser findings when round 1 fails code-part with wiring errors', async () => {
		const bag: Record<string, unknown> = { 'ui-part-code': PASSING_BUNDLE };
		const seenBriefs: UiVisualRepairBrief[] = [];
		let codePartCalls = 0;

		const res = await runUiVisualRepairLoop({
			triggerStep: 'test-part-and-eye-review',
			initialError: BROWSER_ERROR,
			bag,
			runStep: async (stepId) => {
				if (stepId === 'code-part') {
					codePartCalls += 1;
					seenBriefs.push({ ...(bag._uiVisualRepair as UiVisualRepairBrief) });
					if (codePartCalls === 1) {
						// Round 1 introduces 21 wiring findings and leaves broken code in bag.
						bag['ui-part-code'] = JSON.stringify({ files: [{ path: CAL_PATH, content: 'BROKEN' }] });
						bag._uiCodeRepairState = { target: 'Scheduled', bestIssues: ['e1', 'e2'] };
						return {
							failed: true,
							error:
								'UI wiring failed: packages/reports/src/built/components/ScheduledCalendar.svelte — Unwired field view / Unwired field agenda'
						};
					}
					// Round 2 succeeds cleanly.
					bag['ui-part-code'] = PASSING_BUNDLE.replace('Mon14 Dec', 'Mon 14 Dec');
					return { failed: false };
				}
				return { failed: false };
			}
		});

		expect(res.recovered).toBe(true);
		expect(seenBriefs).toHaveLength(2);
		// Round 2 MUST start from the original 0-finding passing base and ONLY the 2 browser findings.
		expect(seenBriefs[1].previousCode).toBe(PASSING_BUNDLE);
		expect(seenBriefs[1].failingPart).toBe('ScheduledCalendar');
		expect(seenBriefs[1].findings).toContain('Mon14 DecTue15 Dec');
		expect(seenBriefs[1].findings).toContain('cal-now-line');
		expect(seenBriefs[1].findings).not.toContain('Unwired field view');
	});
});
