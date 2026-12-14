import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { auditRenderedDomIssues } from '../src/commands/development-tooling/factory-command/factoryRunUiEyeChecks';
import type { RenderedDomSnapshot } from '../src/commands/development-tooling/factory-command/factoryRunUiEyeChecks.types';

const RECEIPT_PATH = join(
	process.cwd(),
	'output/ember/opus/builds/060811/FeedbackWidget/resume-073207/run-receipt.json'
);

function phoneClosedSnap(
	visibleIconControls: RenderedDomSnapshot['visibleIconControls']
): RenderedDomSnapshot {
	return {
		isShell: false,
		viewport: { width: 390, height: 844 },
		rootText: '',
		rootRect: { top: 0, left: 0, right: 44, bottom: 44, width: 44, height: 44 },
		h1s: [],
		headings: [],
		cards: [],
		countLabels: [],
		visibleItemCount: 0,
		emptyCircles: [],
		cardCount: 0,
		cardsWithoutTitle: 0,
		overflowingCards: [],
		overflowingControls: [],
		clippedTexts: [],
		rawIsoDates: [],
		navItems: [],
		activeNavItems: [],
		buttons: [],
		horizontalOverflowPx: 0,
		visibleIconControls
	};
}

describe('FeedbackWidget resume-073207 regression: icon-only 44x44 accessible control counts as content on non-page components', () => {
	it('verifies the stored resume-073207 receipt failed specifically on empty-content in state closed at 390x844', () => {
		if (!existsSync(RECEIPT_PATH)) return;
		const parsed = JSON.parse(readFileSync(RECEIPT_PATH, 'utf8')) as {
			steps?: Array<{ stepId?: string; error?: string }>;
		};
		const failedErr = (parsed.steps ?? [])
			.map((s) => s.error ?? '')
			.find((e) => e.includes('Empty page or content area (no visible text rendered)'));
		expect(failedErr).toBeDefined();
		expect(failedErr).toContain('state="closed"');
		expect(failedErr).toContain('390x844');
	});

	it('passes a non-page component with a visible >=44x44 icon control and accessible name, while failing empty, undersized, unlabeled, and page cases', () => {
		// 1. FeedbackWidget closed at 390px: 44x44 icon button with aria-label="Feedback" -> PASS
		const passIssues = auditRenderedDomIssues(
			phoneClosedSnap([{ el: '<button.trigger>', label: 'Feedback', width: 44, height: 44 }]),
			{ expectedSections: [], componentKind: 'card', state: 'closed' }
		);
		expect(passIssues.filter((i) => i.includes('Empty page or content area'))).toEqual([]);

		// 2. Truly empty component (no visible icon control) -> FAIL
		const emptyIssues = auditRenderedDomIssues(phoneClosedSnap([]), {
			expectedSections: [],
			componentKind: 'card',
			state: 'closed'
		});
		expect(emptyIssues.some((i) => i.includes('Empty page or content area'))).toBe(true);

		// 3. Undersized icon control (< 44x44) -> FAIL
		const smallIssues = auditRenderedDomIssues(
			phoneClosedSnap([{ el: '<button.trigger>', label: 'Feedback', width: 32, height: 32 }]),
			{ expectedSections: [], componentKind: 'card', state: 'closed' }
		);
		expect(smallIssues.some((i) => i.includes('Empty page or content area'))).toBe(true);

		// 4. Unlabeled icon control (empty label) -> FAIL
		const unlabeledIssues = auditRenderedDomIssues(
			phoneClosedSnap([{ el: '<button.trigger>', label: '', width: 44, height: 44 }]),
			{ expectedSections: [], componentKind: 'card', state: 'closed' }
		);
		expect(unlabeledIssues.some((i) => i.includes('Empty page or content area'))).toBe(true);

		// 5. Pages ALWAYS need text even if a 44x44 icon control is present -> FAIL
		const pageIssues = auditRenderedDomIssues(
			phoneClosedSnap([{ el: '<button.trigger>', label: 'Feedback', width: 44, height: 44 }]),
			{ expectedSections: [], componentKind: 'page', state: 'closed' }
		);
		expect(pageIssues.some((i) => i.includes('Empty page or content area'))).toBe(true);
	});
});
