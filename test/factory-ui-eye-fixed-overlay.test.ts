import { describe, expect, test } from 'vitest';
import { auditFixedOverlayAndTopbarIssues } from '../src/commands/development-tooling/factory-command/factoryRunUiEyeFixedOverlap';
import type { RenderedDomSnapshot } from '../src/commands/development-tooling/factory-command/factoryRunUiEyeChecks.types';
import { taskDetailRules } from '../src/commands/development-tooling/factory-command/uiWiringRunTargetRules';

function minimalSnap(overrides: Partial<RenderedDomSnapshot> = {}): RenderedDomSnapshot {
	return {
		isShell: false,
		viewport: { width: 390, height: 844 },
		rootRect: { top: 0, left: 0, right: 390, bottom: 844, width: 390, height: 844 },
		docScrollWidth: 390,
		docClientWidth: 390,
		rootText: 'Submit answer',
		h1s: [],
		headings: [],
		sectionTexts: [],
		navItems: [],
		buttons: [],
		cards: [],
		looseIconsOrButtons: 0,
		visibleItemCount: 0,
		countLabels: [],
		firstContentTop: null,
		emptyBoxes: 0,
		clippedTexts: [],
		missingStyles: [],
		...overrides
	};
}

describe('fixed-overlay and 320px topbar overlap eye checks (x7t8pc)', () => {
	test('flags fixed/floating chat button covering Submit answer at 390px and 320px', () => {
		const issues = auditFixedOverlayAndTopbarIssues(
			minimalSnap({
				fixedOverlayCovers: [
					{ overlay: 'Chat', control: 'Submit answer', overlapPx: 18, viewportWidth: 390 },
					{ overlay: 'Chat', control: 'Submit answer', overlapPx: 22, viewportWidth: 320 }
				]
			}),
			undefined,
			'390x844'
		);
		expect(issues).toHaveLength(2);
		expect(issues[0]).toContain('Submit answer');
		expect(issues[0]).toContain('390px');
		expect(issues[1]).toContain('320px');
	});

	test('flags Personal and Feedback overlapping by 9px at 320px', () => {
		const issues = auditFixedOverlayAndTopbarIssues(
			minimalSnap({
				isShell: true,
				topbarControlOverlaps: [
					{ a: 'Personal', b: 'Feedback', overlapPx: 9, viewportWidth: 320 }
				]
			}),
			undefined,
			'390x844'
		);
		expect(issues).toHaveLength(1);
		expect(issues[0]).toContain('Personal');
		expect(issues[0]).toContain('Feedback');
		expect(issues[0]).toContain('9px');
		expect(issues[0]).toContain('320px');
	});

	test('passes cleanly when no fixed button covers controls and topbar has no overlap', () => {
		const issues = auditFixedOverlayAndTopbarIssues(
			minimalSnap({ fixedOverlayCovers: [], topbarControlOverlaps: [] }),
			undefined,
			'390x844'
		);
		expect(issues).toEqual([]);
	});

	test('HubPagesShell target rules require >=112px phone bottom clearance and 320px Personal/Feedback non-overlap', () => {
		const rules = taskDetailRules('HubPagesShell');
		expect(rules).toContain('112px');
		expect(rules).toContain('Submit answer');
		expect(rules).toContain('320px');
		expect(rules).toContain('Personal');
		expect(rules).toContain('Feedback');
	});
});
