import { describe, expect, test } from 'vitest';
import { chipConsistencyProblems } from '../../../src/commands/development-tooling/build-command/designChipChecks';
import { crossSizeContentProblems } from '../../../src/commands/development-tooling/build-command/designCrossSizeCheck';
import { layoutBrief } from '../../../src/commands/development-tooling/build-command/designDrawRounds';
import { artboardRules } from '../../../src/commands/development-tooling/build-command/designReferenceArtboards';
import type { RoundsState } from '../../../src/commands/development-tooling/build-command/designDrawRounds.types';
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

describe('redraw brief for layouts missing a reference picture', () => {
	test('includes desktop html when drawing a layout missing from redraw references (e.g. tablet)', () => {
		const state = {
			sources: {
				brief: 'The request: HubWorkDialog',
				hasRework: false,
				pictures: [
					{
						path: 'approved-0.png',
						bytes: Buffer.alloc(0),
						sha256: 'd',
						width: 1440,
						height: 960
					},
					{
						path: 'approved-1.png',
						bytes: Buffer.alloc(0),
						sha256: 'p',
						width: 390,
						height: 1060
					}
				]
			},
			drawn: {
				desktop: {
					title: 'Work in progress: desktop',
					html: '<html><body><div role="dialog"><h2>Work in progress</h2></div></body></html>',
					size: { width: 1440, height: 960 }
				}
			},
			artboards: [],
			checks: []
		} as unknown as RoundsState;

		expect(layoutBrief(state, 'tablet')).toContain('<h2>Work in progress</h2>');
		expect(layoutBrief(state, 'phone')).not.toContain('<h2>Work in progress</h2>');
		expect(layoutBrief(state, 'desktop')).not.toContain('<h2>Work in progress</h2>');
	});

	test('artboardRules scopes phone Show N more rule to items shown on desktop', async () => {
		const rules = (await artboardRules(process.cwd(), 'phone', '390x1060')).join('\n');
		expect(rules).toMatch(
			/hide phone list items that are shown on desktop without a visible "Show N more"/i
		);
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
		expect(
			productRuleProblems([desktopGrid, tabletDetail], false).some((p) =>
				/full-width single-column rows/i.test(p.problem)
			)
		).toBe(true);
	});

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

describe('overlay sheet parity against dimmed desktop host page', () => {
	test('ignores dimmed host-page chips, heading and cards when phone renders a full-screen dialog sheet', () => {
		const desktopModalOverHome: BoardSnapshot = {
			...board('Desktop', ['Approve the Atlas deploy plan']),
			heading: 'Home',
			actions: [],
			cards: [{ title: 'Needs you', rows: ['Approve the Atlas deploy plan'] }],
			statusChips: [
				{ text: 'Laptop overloaded', inTopBar: true },
				{ text: '3 need you', inTopBar: true }
			],
			statusBlocks: [{ text: 'Home status', top: 800, bottom: 840 }],
			isOverlay: false
		};
		const phoneSheet: BoardSnapshot = {
			...board('Phone', []),
			heading: 'Work in progress',
			actions: [],
			cards: [],
			statusChips: [],
			topIconBadges: [],
			statusBlocks: [],
			isOverlay: true
		};
		expect(chipConsistencyProblems([desktopModalOverHome, phoneSheet])).toEqual([]);
		expect(crossSizeContentProblems([desktopModalOverHome, phoneSheet])).toEqual([]);
		expect(productRuleProblems([desktopModalOverHome, phoneSheet], true)).toEqual([]);

		const nonOverlayPhone: BoardSnapshot = { ...phoneSheet, isOverlay: false };
		expect(chipConsistencyProblems([desktopModalOverHome, nonOverlayPhone]).length).toBeGreaterThan(
			0
		);
		expect(
			crossSizeContentProblems([desktopModalOverHome, nonOverlayPhone]).some((p) =>
				/heading "Work in progress" does not match desktop "Home"/i.test(p.problem)
			)
		).toBe(true);
		expect(
			productRuleProblems([desktopModalOverHome, nonOverlayPhone], true).some((p) =>
				/omits the status block/i.test(p.problem)
			)
		).toBe(true);
	});
});
