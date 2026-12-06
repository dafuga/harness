import { expect, test } from 'vitest';
import type { BoardSnapshot } from '../../../src/commands/development-tooling/build-command/designSelfCheckDefects.types';
import { productRuleProblems } from '../../../src/commands/development-tooling/build-command/designShellAndRuleChecks';
import { withTempDir } from '../../support/temporary';
import { pageFixtureDraw } from './designPageDrawFixture';

const boardSizes: Record<string, { width: number; height: number }> = {
	Phone: { width: 390, height: 844 },
	Tablet: { width: 834, height: 1194 },
	Desktop: { width: 1440, height: 900 }
};

const emptyBoard = (artboard: string, overrides: Partial<BoardSnapshot> = {}): BoardSnapshot => ({
	artboard,
	...(boardSizes[artboard] ?? boardSizes.Desktop),
	notes: [],
	cards: [],
	actions: [],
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
	...overrides
});

test(
	'self-check fails HubBrowserViewerDialog ab5c828379d9 for not-recorded jargon, empty tile bands, and narrow phone tiles',
	() =>
		withTempDir('design-browser-viewer-fail-', async (root) => {
			const { receipt } = await pageFixtureDraw(root, {
				page: 'HubBrowserViewerDialog',
				subdir: 'hub-browser-viewer-dialog-ab5c82',
				withReferences: false
			});
			expect(receipt.status).toBe('blocked');
			const problems = receipt.checks[0]?.problems ?? [];
			for (const board of ['Desktop', 'Tablet', 'Phone']) {
				expect(
					problems.some(
						(p) => p.artboard === board && /not recorded|internal.*jargon/i.test(p.problem)
					)
				).toBe(true);
				expect(
					problems.some(
						(p) => p.artboard === board && /empty vertical gap|tile.*gap/i.test(p.problem)
					)
				).toBe(true);
			}
			expect(
				problems.some((p) => p.artboard === 'Phone' && /narrow.*tile/i.test(p.problem))
			).toBe(true);
		}),
	90_000
);

test(
	'self-check passes HubBrowserViewerDialog once not-recorded jargon, fixed tile heights, and narrow phone tiles are fixed',
	() =>
		withTempDir('design-browser-viewer-pass-', async (root) => {
			const { receipt } = await pageFixtureDraw(root, {
				page: 'HubBrowserViewerDialog',
				subdir: 'hub-browser-viewer-dialog-ab5c82',
				withReferences: false,
				mutate: (_layout, html) =>
					html
						.replace(/aspect-ratio:\s*1\s*\/\s*1;?/g, '')
						.replace(/repeat\(2,\s*minmax\(0,\s*120px\)\)/g, 'repeat(2,minmax(0,1fr))')
						.replace(/justify-content:\s*center;?/g, '')
						.replace(/>not recorded</gi, '>Today<')
			});
			expect(receipt.status).toBe('review');
			expect(receipt.checks[0]?.problems).toEqual([]);
		}),
	90_000
);

test(
	'self-check fails HubConfirmAnswerDialog zzctkh for Last answer Not recorded even after removing not measured',
	() =>
		withTempDir('design-confirm-answer-fail-', async (root) => {
			const { receipt } = await pageFixtureDraw(root, {
				page: 'HubConfirmAnswerDialog',
				subdir: 'hub-confirm-answer-dialog-zzctkh',
				withReferences: false,
				mutate: (_layout, html) =>
					html
						.replace(/Free space not measured/gi, '42 GB free')
						.replace(/>Not measured</gi, '>42 GB free<')
			});
			expect(receipt.status).toBe('blocked');
			const problems = receipt.checks[0]?.problems ?? [];
			for (const board of ['Desktop', 'Tablet', 'Phone']) {
				expect(
					problems.some(
						(p) => p.artboard === board && /not recorded|internal.*jargon/i.test(p.problem)
					)
				).toBe(true);
			}
		}),
	90_000
);

test(
	'self-check passes HubConfirmAnswerDialog once jargon values are replaced and tiles size to content',
	() =>
		withTempDir('design-confirm-answer-pass-', async (root) => {
			const { receipt } = await pageFixtureDraw(root, {
				page: 'HubConfirmAnswerDialog',
				subdir: 'hub-confirm-answer-dialog-zzctkh',
				withReferences: false,
				mutate: (_layout, html) =>
					html
						.replace(/min-height:\s*160px;?/g, '')
						.replace(/height:\s*160px;?/g, '')
						.replace(/aspect-ratio:\s*1\s*\/\s*1;?/g, '')
						.replace(/Free space not measured/gi, '42 GB free')
						.replace(/>Not measured</gi, '>42 GB free<')
						.replace(/>Not recorded</gi, '>None yet<')
			});
			expect(receipt.status).toBe('review');
			expect(receipt.checks[0]?.problems).toEqual([]);
		}),
	90_000
);

test('not-recorded jargon check catches value cells while preserving approved copy and Explorer pages', () => {
	for (const bad of [
		'Last reviewed not recorded',
		'Last answer Not recorded',
		'Owner: Not recorded',
		'Attachments not recorded'
	]) {
		expect(
			productRuleProblems([emptyBoard('Desktop', { bodyText: bad })], false, 'HubBrowserViewerDialog')
				.some((p) => /not recorded|jargon/i.test(p.problem))
		).toBe(true);
	}
	for (const ok of [
		'Last backup not recorded',
		'Trusted via your Google account · Last backup not recorded',
		'Last backup: not recorded'
	]) {
		expect(
			productRuleProblems([emptyBoard('Desktop', { bodyText: ok })], false, 'VaultSettingsPage')
		).toEqual([]);
	}
	expect(
		productRuleProblems(
			[emptyBoard('Desktop', { bodyText: 'App route Not recorded' })],
			false,
			'EntityPage'
		)
	).toEqual([]);
});

test('narrow phone tile check flags cramped phone tiles without affecting full-width phone or desktop tiles', () => {
	const narrowPhone = emptyBoard('Phone', {
		narrowTiles: [{ tileWidth: 120, tileHeight: 120, containerWidth: 330, columns: 2 }]
	});
	expect(
		productRuleProblems([narrowPhone], false, 'HubBrowserViewerDialog').some((p) =>
			/narrow.*120x120px.*tile/i.test(p.problem)
		)
	).toBe(true);
	const widePhone = emptyBoard('Phone', {
		narrowTiles: [{ tileWidth: 173, tileHeight: 120, containerWidth: 358, columns: 2 }]
	});
	expect(productRuleProblems([widePhone], false, 'HubBrowserViewerDialog')).toEqual([]);
	const compactDesktop = emptyBoard('Desktop', {
		narrowTiles: [{ tileWidth: 134, tileHeight: 134, containerWidth: 280, columns: 2 }]
	});
	expect(productRuleProblems([compactDesktop], false, 'HubBrowserViewerDialog')).toEqual([]);
});
