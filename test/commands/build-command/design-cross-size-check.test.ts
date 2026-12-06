import { describe, expect, test } from 'vitest';
import { crossSizeContentProblems } from '../../../src/commands/development-tooling/build-command/designCrossSizeCheck';
import { layoutBrief } from '../../../src/commands/development-tooling/build-command/designDrawRounds';
import type { RoundsState } from '../../../src/commands/development-tooling/build-command/designDrawRounds.types';
import type { BoardSnapshot } from '../../../src/commands/development-tooling/build-command/designSelfCheckDefects.types';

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
		topNavItems: [],
		tabItems: [],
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
