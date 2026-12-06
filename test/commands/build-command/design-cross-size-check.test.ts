import { describe, expect, test } from 'vitest';
import { crossSizeContentProblems } from '../../../src/commands/development-tooling/build-command/designCrossSizeCheck';
import { layoutBrief } from '../../../src/commands/development-tooling/build-command/designDrawRounds';
import type { RoundsState } from '../../../src/commands/development-tooling/build-command/designDrawRounds.types';
import { referencePrompt } from '../../../src/commands/development-tooling/build-command/designReferenceArtboards';
import type { BoardSnapshot } from '../../../src/commands/development-tooling/build-command/designSelfCheckDefects.types';
import { productRuleProblems } from '../../../src/commands/development-tooling/build-command/designShellAndRuleChecks';

const widths: Record<string, number> = { Desktop: 1440, Tablet: 834, Phone: 390 };

function board(artboard: string, rows: string[]): BoardSnapshot {
	return {
		artboard,
		width: widths[artboard] ?? 390,
		height: 900,
		notes: [],
		heading: 'Verify Atlas',
		actions: ['Cancel'],
		cards: [{ title: 'Steps', rows }],
		statusChips: [],
		topIconBadges: [],
		navItems: [],
		activeNavItems: [],
		topNavItems: [],
		tabItems: [],
		activeTabItems: [],
		searchBoxes: [],
		statusBlocks: [],
		lists: [],
		bodyText: '',
		codeInputs: []
	};
}

describe('cross-size design parity checks and rework brief', () => {
	test('reports all mismatching list rows in a single check round', () => {
		const desktop = board('Desktop', ['New device', 'Google sign-in', 'London, UK']);
		const tablet = board('Tablet', ['Google account', 'Sign-in near', 'London, UK']);
		const problems = crossSizeContentProblems([desktop, tablet]);
		expect(problems.map((p) => p.problem)).toEqual([
			'Tablet list "Steps" item "google account" differs from desktop "new device".',
			'Tablet list "Steps" item "sign-in near" differs from desktop "google sign-in".'
		]);
	});

	test('normalizes multiline, repeated, and literal escaped whitespace in action parity checks', () => {
		const desktop = { ...board('Desktop', ['Step 1']), actions: ['Copy code', 'Close'] };
		const tablet = { ...board('Tablet', ['Step 1']), actions: ['\n  \n  Copy   code\n', '  Close\t'] };
		const phone = { ...board('Phone', ['Step 1']), actions: ['\\n \\n copy code\\n', 'Close', '  \\n  '] };
		expect(crossSizeContentProblems([desktop, tablet, phone])).toEqual([]);

		const missingActionPhone = { ...board('Phone', ['Step 1']), actions: ['\\n \\n Close\\n'] };
		expect(crossSizeContentProblems([desktop, missingActionPhone]).map((p) => p.problem)).toEqual([
			'Phone is missing action "copy code" shown on desktop.'
		]);
	});
});

describe('overlay action parity checks', () => {
	test('does not fail Phone full-screen overlay sheets for missing Desktop background-scrim page buttons', () => {
		const desktopWithScrim = {
			...board('Desktop', ['Step 1']),
			actions: [
				'Atlas Recommended Always on',
				'Cedar Free space unknown',
				'Studio Mac Used yesterday',
				'Other… Write your own answer'
			]
		};
		const phoneSheet = {
			...board('Phone', ['Step 1']),
			actions: [],
			isOverlay: true
		};
		expect(crossSizeContentProblems([desktopWithScrim, phoneSheet])).toEqual([]);

		const desktopOverlay = { ...desktopWithScrim, isOverlay: true };
		expect(crossSizeContentProblems([desktopOverlay, phoneSheet])).toEqual([]);

		const nonOverlayPhone = { ...board('Phone', ['Step 1']), actions: [] };
		expect(crossSizeContentProblems([desktopWithScrim, nonOverlayPhone]).length).toBeGreaterThan(0);
	});
});

describe('rework brief desktop html sharing', () => {

	test('includes desktop html in tablet and phone briefs during rework even with reviewed pictures', () => {
		const state = {
			sources: {
				brief: 'The request: VaultSettingsPage',
				hasRework: true,
				pictures: [
					{
						path: 'reviewed-0.png',
						bytes: Buffer.alloc(0),
						sha256: 'abc',
						width: 1440,
						height: 900
					}
				]
			},
			drawn: {
				desktop: {
					title: 'Desktop',
					html: '<html><body><h1>Reworked Desktop</h1></body></html>',
					size: { width: 1440, height: 900 }
				}
			},
			artboards: [],
			checks: []
		} as unknown as RoundsState;

		expect(layoutBrief(state, 'tablet')).toContain('<h1>Reworked Desktop</h1>');
		expect(layoutBrief(state, 'phone')).toContain('<h1>Reworked Desktop</h1>');
		expect(layoutBrief(state, 'desktop')).not.toContain('<h1>Reworked Desktop</h1>');
	});
});

describe('tablet row-list product rule parity', () => {
	test('allows tablet single-column detail rows when desktop passes with a single-column detail card, while still flagging collapsed multi-column grids', () => {
		const rowList = {
			itemCount: 5,
			columns: 1,
			avgWidth: 488,
			avgHeight: 48,
			hasActionButtons: false
		};
		const desktopDetail = {
			...board('Desktop', ['Google sign-in', 'Number match', 'Face ID']),
			lists: [rowList]
		};
		const tabletDetail = {
			...board('Tablet', ['Google sign-in', 'Number match', 'Face ID']),
			lists: [rowList]
		};
		expect(productRuleProblems([desktopDetail, tabletDetail], false)).toEqual([]);

		const desktopGrid = {
			...board('Desktop', ['Atlas', 'Birch', 'Cedar']),
			lists: [{ itemCount: 5, columns: 3, avgWidth: 220, avgHeight: 160, hasActionButtons: false }]
		};
		const gridProblems = productRuleProblems([desktopGrid, tabletDetail], false);
		expect(gridProblems.some((p) => /full-width single-column rows/i.test(p.problem))).toBe(true);
		expect(gridProblems.some((p) => /content-height compact tiles/i.test(p.problem))).toBe(true);
		expect(gridProblems.some((p) => /square tiles/i.test(p.problem))).toBe(false);
	});
});

describe('phone tile wording in referencePrompt', () => {
	test('phone referencePrompt asks for content-height compact tiles instead of square tiles', async () => {
		const prompt = await referencePrompt(process.cwd(), 'HubProjectsPage', [], {
			layout: 'phone',
			size: { width: 390, height: 844 },
			brief: 'Show projects.'
		});
		expect(prompt).toContain('content-height compact tiles');
		expect(prompt).not.toMatch(/square tiles/i);
	});
});

describe('phone collapsed row-list parity', () => {

	test('flags collapsed phone row lists even when desktop has multiple cards if one card has a multi-column grid', () => {
		const desktopMulti = {
			...board('Desktop', ['Posts', 'Summary']),
			cards: [
				{ title: 'Summary', rows: ['Updated'] },
				{ title: 'Posts', rows: ['Post A', 'Post B', 'Post C'] }
			],
			lists: [{ itemCount: 3, columns: 3, avgWidth: 220, avgHeight: 180, hasActionButtons: false }]
		};
		const phoneRows = {
			...board('Phone', ['Posts', 'Summary']),
			lists: [{ itemCount: 2, columns: 1, avgWidth: 320, avgHeight: 72, hasActionButtons: false }]
		};
		expect(
			productRuleProblems([desktopMulti, phoneRows], false).some(
				(p) => p.artboard === 'Phone' && /full-width single-column rows/i.test(p.problem)
			)
		).toBe(true);
	});
});
