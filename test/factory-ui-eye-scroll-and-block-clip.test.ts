import { describe, expect, it } from 'vitest';
import {
	auditRenderedDomIssues,
	type RenderedDomSnapshot
} from '../src/commands/development-tooling/factory-command/factoryRunUiEyeChecks';
import { filterScrollAndBlockClipCandidates } from '../src/commands/development-tooling/factory-command/factoryRunUiEyeScrollClip';
import { buildVisualRepairPrompt } from '../src/commands/development-tooling/factory-command/factoryRunUiRepairLoop';
import { computePreservedNonFailingFiles } from '../src/commands/development-tooling/factory-command/uiWiringRunBuild';

function baseSnap(overrides: Partial<RenderedDomSnapshot> = {}): RenderedDomSnapshot {
	return {
		isShell: false,
		viewport: { width: 1440, height: 900 },
		rootText: 'Scheduled Mon 14 Dec',
		rootRect: { top: 44, left: 52, right: 1388, bottom: 860, width: 1336, height: 816 },
		firstContentTop: 44,
		h1s: [{ text: 'Scheduled', visible: true }],
		headings: [{ tag: 'h1', text: 'Scheduled', visible: true }],
		cards: [],
		looseIconsOrButtons: 0,
		clippedTexts: [],
		countLabels: [],
		visibleItemCount: 5,
		sectionTexts: ['Scheduled'],
		...overrides
	};
}

describe('eye checks: hidden scroll-area content without hint, vertically clipped blocks, and --findings-file in visual repair', () => {
	it('fails when items are hidden below a scroll fold without a visible hint (ScheduledCalendar 09:00 cutoff)', () => {
		const issues = auditRenderedDomIssues(
			baseSnap({
				hiddenScrollAreas: [
					{
						el: 'div.cal-week-scroll',
						hiddenCount: 4,
						totalCount: 5,
						scrollH: 1440,
						clientH: 520,
						sampleText: '09:30 Daily digest'
					}
				]
			})
		);
		expect(issues.some((i) => /Content hidden in scroll area <div\.cal-week-scroll> at 1440x900: 4 of 5 items sit below the fold/i.test(i))).toBe(true);
	});

	it('fails when text is cut off vertically inside a block (08:00 Morning tracker sync)', () => {
		const issues = auditRenderedDomIssues(
			baseSnap({
				verticallyClippedBlocks: [
					{
						el: 'button.cal-event',
						text: '08:00 Morning tracker sync',
						scrollH: 38,
						clientH: 24
					}
				]
			})
		);
		expect(issues.some((i) => /Text cut off vertically in <button\.cal-event> at 1440x900 \("08:00 Morning tracker sync"\)/i.test(i))).toBe(true);
	});

	it('exempts exact 1px absolute sr-only elements in both scroll and vertical-clip checks while keeping genuine cuts red', () => {
		const srMeta = { pos: 'absolute', cw: 1, ch: 1, ox: 'hidden', oy: 'hidden' };
		const visibleMeta = { pos: 'relative', cw: 140, ch: 24, ox: 'hidden', oy: 'hidden' };
		const filtered = filterScrollAndBlockClipCandidates({
			scrollCandidates: [
				{
					el: 'div.sr-only',
					scrollH: 180,
					clientH: 1,
					hostHintPresent: false,
					meta: srMeta,
					items: [{ belowFold: true, text: 'personal', meta: srMeta }]
				}
			],
			clipCandidates: [
				{ el: 'span.sr-only', text: 'personal', scrollH: 18, clientH: 1, meta: srMeta },
				{ el: 'button.cal-event', text: '08:00 Morning tracker sync', scrollH: 38, clientH: 24, meta: visibleMeta }
			],
			undersizedPhoneButtons: []
		});
		expect(filtered.hiddenScrollAreas).toEqual([]);
		expect(filtered.verticallyClippedBlocks).toEqual([
			{ el: 'button.cal-event', text: '08:00 Morning tracker sync', scrollH: 38, clientH: 24 }
		]);
		expect(() => filterScrollAndBlockClipCandidates([] as never)).toThrow(
			/Invalid scroll\/clip DOM collector payload/
		);
	});

	it('passes cleanly when no scroll area hides items without a hint and no block clips text vertically', () => {
		const issues = auditRenderedDomIssues(
			baseSnap({
				hiddenScrollAreas: [],
				verticallyClippedBlocks: []
			})
		);
		expect(issues.filter((i) => /Content hidden in scroll area|Text cut off vertically/i.test(i))).toEqual([]);
	});

	it('fails when phone buttons are under 44px (e.g. < and > arrows at 24px wide on 390x844)', () => {
		const issues = auditRenderedDomIssues(
			baseSnap({
				viewport: { width: 390, height: 844 },
				undersizedPhoneButtons: [
					{ el: 'button.cal-nav-prev', label: '<', width: 24, height: 44, isIcon: true },
					{ el: 'button.cal-nav-next', label: '>', width: 24, height: 44, isIcon: true }
				]
			})
		);
		expect(issues.some((i) => /Phone button too small on <button\.cal-nav-prev> at 390x844 \("<", 24x44px\):.*44x44px/i.test(i))).toBe(true);
		expect(issues.some((i) => /Phone button too small on <button\.cal-nav-next> at 390x844 \(">", 24x44px\):.*44x44px/i.test(i))).toBe(true);

		// Desktop viewport is not flagged by phone button check.
		const desktopIssues = auditRenderedDomIssues(
			baseSnap({
				viewport: { width: 1440, height: 900 },
				undersizedPhoneButtons: [{ el: 'button.cal-nav-prev', label: '<', width: 24, height: 44, isIcon: true }]
			})
		);
		expect(desktopIssues.filter((i) => /Phone button too small/i.test(i))).toEqual([]);
	});

	it('injects --review-findings / --findings-file coordinator findings alongside browser findings into the visual repair prompt', () => {
		const prompt = buildVisualRepairPrompt({
			round: 1,
			triggerStep: 'test-part-and-eye-review',
			failingPart: 'ScheduledCalendar',
			failingParts: ['ScheduledCalendar'],
			findings: 'Glued words on <div.cal-head-row> / Empty optional element (div.cal-now-line)',
			coordinatorFindings: '1. Week grid cuts off at 09:00\n2. 08:00 block clips title\n3. Lisbon time pill on its own line',
			previousCode: JSON.stringify({
				files: [{ path: 'packages/reports/src/built/components/ScheduledCalendar.svelte', content: '<div />' }]
			}),
			effort: 'medium'
		});
		expect(prompt).toContain('Coordinator review findings (MANDATORY');
		expect(prompt).toContain('Week grid cuts off at 09:00');
		expect(prompt).toContain('Glued words on <div.cal-head-row>');
	});

	it('unlocks non-failing files when coordinatorFindings may span page + child (Scheduled 103505) while locking pure browser-only failures', () => {
		const prevFiles = [
			{ path: 'packages/reports/src/built/pages/HubScheduledPage.svelte', content: '<main />' },
			{ path: 'packages/reports/src/built/components/ScheduledCalendar.svelte', content: '<div />' },
			{ path: 'packages/reports/src/built/components/ScheduledCard.svelte', content: '<article />' }
		];
		const locked = computePreservedNonFailingFiles(prevFiles, { failingParts: ['ScheduledCalendar'] });
		expect([...locked.keys()]).toEqual([
			'packages/reports/src/built/pages/HubScheduledPage.svelte',
			'packages/reports/src/built/components/ScheduledCard.svelte'
		]);

		const unlockedForCoordinator = computePreservedNonFailingFiles(prevFiles, {
			failingParts: ['ScheduledCalendar'],
			coordinatorFindings: '3. Lisbon time pill orphaned below h1\n4. toolbar groups run together'
		});
		expect(unlockedForCoordinator.size).toBe(0);

		const coordPrompt = buildVisualRepairPrompt({
			round: 1,
			triggerStep: 'test-part-and-eye-review',
			failingPart: 'ScheduledCalendar',
			failingParts: ['ScheduledCalendar'],
			findings: 'Glued words on <div.cal-head-row>',
			coordinatorFindings: '3. Lisbon time pill orphaned below h1',
			previousCode: JSON.stringify({ files: prevFiles }),
			effort: 'medium'
		});
		expect(coordPrompt).not.toContain('LOCKED byte-for-byte');
		expect(coordPrompt).toContain('--- packages/reports/src/built/pages/HubScheduledPage.svelte ---');
		expect(coordPrompt).toContain('--- packages/reports/src/built/components/ScheduledCalendar.svelte ---');
	});
});
