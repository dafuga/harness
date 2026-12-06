import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { designProductRules } from '../../../src/commands/development-tooling/build-command/designProductRules';
import type { BoardSnapshot } from '../../../src/commands/development-tooling/build-command/designSelfCheckDefects.types';
import { productRuleProblems } from '../../../src/commands/development-tooling/build-command/designShellAndRuleChecks';
import {
	composeSharedShellArtboard,
	expectedShellSelection,
	extractPageContent,
	loadSharedShell
} from '../../../src/commands/development-tooling/build-command/designSharedShell';
import { withTempDir } from '../../support/temporary';
import { pageFixtureDraw } from './designPageDrawFixture';

const repoRoot = process.cwd();
const fixtureDir = join(repoRoot, 'test/commands/build-command/fixtures/hub-xfeed-page-4ryslq');

test(
	'self-check fails HubXFeedPage run-4rySlQ fixture for Home active nav, empty tile gap, and jargon footer',
	() =>
		withTempDir('design-xfeed-4ryslq-fail-', async (root) => {
			const { receipt } = await pageFixtureDraw(root, {
				page: 'HubXFeedPage',
				subdir: 'hub-xfeed-page-4ryslq',
				withReferences: false
			});
			expect(receipt.status).toBe('blocked');
			const problems = receipt.checks[0]?.problems ?? [];
			for (const board of ['Desktop', 'Tablet', 'Phone']) {
				expect(
					problems.some(
						(p) => p.artboard === board && /active.*home|expected.*agents/i.test(p.problem)
					)
				).toBe(true);
				expect(
					problems.some(
						(p) =>
							p.artboard === board &&
							/run time not measured|internal.*jargon|debug/i.test(p.problem)
					)
				).toBe(true);
			}
			expect(
				problems.some(
					(p) => p.artboard === 'Desktop' && /tile.*empty.*gap|empty vertical gap/i.test(p.problem)
				)
			).toBe(true);
		}),
	90_000
);

test(
	'self-check passes HubXFeedPage run-4rySlQ once active nav is Agents, tiles size to content, and jargon is removed',
	() =>
		withTempDir('design-xfeed-4ryslq-pass-', async (root) => {
			const shell = await loadSharedShell(repoRoot);
			const sizes = {
				desktop: { width: 1440, height: 900 },
				tablet: { width: 834, height: 1194 },
				phone: { width: 390, height: 844 }
			};
			const files = { desktop: 'Desktop.html', tablet: 'Tablet.html', phone: 'Phone.html' };
			const { receipt } = await pageFixtureDraw(root, {
				page: 'HubXFeedPage',
				subdir: 'hub-xfeed-page-4ryslq',
				withReferences: false,
				mutate: (layout) => {
					const raw = readFileSync(join(fixtureDir, files[layout]), 'utf8');
					const cleaned = extractPageContent(raw)
						.replace(/aspect-ratio:\s*1\s*\/\s*1;?/g, '')
						.replace(/\s*&middot;\s*Run time not measured/gi, '')
						.replace(/\s*·\s*Run time not measured/gi, '');
					return composeSharedShellArtboard(
						shell,
						'HubXFeedPage',
						{ layout, size: sizes[layout] },
						cleaned
					).html;
				}
			});
			expect(receipt.status).toBe('review');
			expect(receipt.checks[0]?.problems).toEqual([]);
		}),
	90_000
);

test('app map owns HubXFeedPage under Agents and product rules ban empty tile gaps and internal jargon', async () => {
	expect(expectedShellSelection('HubXFeedPage')).toEqual({
		sidebar: 'agents',
		phoneTab: 'agents'
	});
	expect(expectedShellSelection('HubXfeedPage')).toEqual({
		sidebar: 'agents',
		phoneTab: 'agents'
	});
	const rules = (await designProductRules(repoRoot)).join('\n');
	expect(rules).toMatch(/content-height|size.*to.*content/i);
	expect(rules).toMatch(/internal|debug/i);
	expect(rules).toMatch(/run time not measured/i);
	expect(rules).not.toMatch(/never include[^.\n]*"not measured"/i);
	expect(rules).toMatch(/muted\s+"not measured"\s+or\s+"not recorded"/i);
});

test('jargon check rejects internal telemetry phrases while allowing muted Not measured/Not recorded field values', () => {
	const board = (bodyText: string): BoardSnapshot => ({
		artboard: 'Desktop',
		width: 1440,
		height: 900,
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
		bodyText
	});
	for (const ok of [
		'Last backup not recorded',
		'Frame rate Not measured',
		'Last ping Not recorded',
		'Free space Not measured'
	]) {
		expect(productRuleProblems([board(ok)], false, 'GamePreviewPage')).toEqual([]);
	}
	for (const bad of [
		'Synced 2 min ago from Studio Mac · Run time not measured',
		'Run time not measured',
		'Render time not measured',
		'Debug output',
		'TODO: replace copy'
	]) {
		expect(
			productRuleProblems([board(bad)], false, 'HubXFeedPage').some((p) =>
				/jargon|run time not measured|timing|placeholder/i.test(p.problem)
			)
		).toBe(true);
	}
});

test(
	'self-check fails when page heading matches a nav entry other than the highlighted nav item',
	() =>
		withTempDir('design-heading-nav-mismatch-', async (root) => {
			const shell = await loadSharedShell(repoRoot);
			const sizes = {
				desktop: { width: 1440, height: 900 },
				tablet: { width: 834, height: 1194 },
				phone: { width: 390, height: 844 }
			};
			const { receipt } = await pageFixtureDraw(root, {
				page: 'HubOverviewPage',
				subdir: 'hub-xfeed-page-4ryslq',
				withReferences: false,
				mutate: (layout) =>
					composeSharedShellArtboard(
						shell,
						'HubOverviewPage',
						{ layout, size: sizes[layout] },
						'<style>.p{padding:24px}</style><div class="p"><header><h1>Reminders</h1></header><main><p>All caught up.</p></main></div>'
					).html
			});
			expect(receipt.status).toBe('blocked');
			const problems = receipt.checks[0]?.problems ?? [];
			expect(
				problems.some(
					(p) => p.artboard === 'Desktop' && /heading.*reminders|active/i.test(p.problem)
				)
			).toBe(true);
			expect(
				problems.some((p) => p.artboard === 'Phone' && /heading.*reminders|active/i.test(p.problem))
			).toBe(true);
		}),
	90_000
);
