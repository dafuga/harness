import { expect, test } from 'vitest';
import {
	mockDesignPublisher,
	mockDesignTracker
} from '../../../src/commands/development-tooling/build-command/designDrawMock';
import { drawPageDesign } from '../../../src/commands/development-tooling/build-command/designPageDraw';
import {
	expectedShellSelection,
	loadSharedShell,
	renderSharedShell,
	usesHubShell
} from '../../../src/commands/development-tooling/build-command/designSharedShell';
import { shellConsistencyProblems } from '../../../src/commands/development-tooling/build-command/designShellChecks';
import type { HubShellContract } from '../../../src/commands/development-tooling/build-command/designProductRules.types';
import type { BoardSnapshot } from '../../../src/commands/development-tooling/build-command/designSelfCheckDefects.types';
import { withTempDir } from '../../support/temporary';

const repoRoot = process.cwd();

const hubShell: HubShellContract = {
	brand: 'Harness Hub',
	sidebarItems: [
		'Home',
		'Tasks',
		'Reminders',
		'Agents',
		'Projects',
		'Scheduled',
		'Plans',
		'Settings'
	],
	phoneTabs: ['Home', 'Tasks', 'Reminders', 'Agents', 'More']
};

function sidebarSnapshot(
	artboard: 'Desktop' | 'Tablet',
	overrides: Partial<BoardSnapshot> = {}
): BoardSnapshot {
	return {
		artboard,
		width: artboard === 'Desktop' ? 1440 : 834,
		height: artboard === 'Desktop' ? 900 : 1194,
		notes: [],
		sidebar: {
			top: 0,
			bottom: artboard === 'Desktop' ? 900 : 1194,
			height: artboard === 'Desktop' ? 900 : 1194
		},
		cards: [],
		actions: [],
		statusChips: [],
		topIconBadges: [],
		brand: 'Harness Hub',
		brandLogo: 'missing',
		navItems: ['home', 'tasks', 'reminders', 'agents', 'projects', 'scheduled', 'plans', 'settings'],
		activeNavItems: ['projects'],
		topNavItems: [],
		tabItems: [],
		activeTabItems: [],
		searchBoxes: [],
		statusBlocks: [],
		lists: [],
		bodyText: '',
		isOverlay: false,
		codeInputs: [],
		...overrides
	};
}

test('usesHubShell and expectedShellSelection include mapped Hub pages like ProjectOverviewPage and EntityPage', () => {
	for (const page of ['ProjectOverviewPage', 'EntityPage', 'ProjectGatePage', 'CatalogPage']) {
		expect(usesHubShell(page)).toBe(true);
		expect(usesHubShell(`the page ${page}`)).toBe(true);
		expect(expectedShellSelection(page)).toEqual({ sidebar: 'projects', phoneTab: 'more' });
	}
	expect(usesHubShell('PhonePairingPage')).toBe(true);
	expect(expectedShellSelection('PhonePairingPage')).toEqual({
		sidebar: 'settings',
		phoneTab: 'more'
	});
	expect(usesHubShell('StandaloneDocsPage')).toBe(false);
	expect(usesHubShell('GamePreviewPage')).toBe(false);
	expect(usesHubShell('NewProjectDialog')).toBe(false);
});

test('renderSharedShell supplies canonical logoSvg and Projects active nav for ProjectOverviewPage and EntityPage', async () => {
	const shell = await loadSharedShell(repoRoot);
	for (const page of ['ProjectOverviewPage', 'EntityPage']) {
		const desktop = renderSharedShell(shell, page, 'desktop', { width: 1440, height: 900 });
		expect(desktop.activeNav).toBe('projects');
		expect(desktop.markup).toContain(shell.logoSvg);
		expect(desktop.markup).toContain('data-harness-component="sidebar"');
		const phone = renderSharedShell(shell, page, 'phone', { width: 390, height: 844 });
		expect(phone.activeTab).toBe('more');
		expect(phone.markup).toContain('data-harness-component="phone-tab-bar"');
	}
});

test('shellConsistencyProblems enforces shared Hub logo on ProjectOverviewPage and EntityPage, but not on non-Hub pages', () => {
	const missingLogoBoards = [sidebarSnapshot('Desktop'), sidebarSnapshot('Tablet')];
	for (const target of ['the page ProjectOverviewPage', 'the page EntityPage']) {
		const problems = shellConsistencyProblems(missingLogoBoards, target, hubShell);
		expect(problems.some((p) => p.artboard === 'Desktop' && /non-shared logo/i.test(p.problem))).toBe(
			true
		);
		expect(problems.some((p) => p.artboard === 'Tablet' && /non-shared logo/i.test(p.problem))).toBe(
			true
		);
	}

	const nonHubBoards = [
		sidebarSnapshot('Desktop', {
			brand: 'Docs Portal',
			brandLogo: 'missing',
			navItems: ['getting started', 'api reference'],
			activeNavItems: ['getting started']
		}),
		sidebarSnapshot('Tablet', {
			brand: 'Docs Portal',
			brandLogo: 'missing',
			navItems: ['getting started', 'api reference'],
			activeNavItems: ['getting started']
		})
	];
	expect(shellConsistencyProblems(nonHubBoards, 'the page StandaloneDocsPage', hubShell)).toEqual(
		[]
	);
});

function contentOnlyPageHtml(title: string, layout: string) {
	const cols = layout === 'phone' ? 2 : 3;
	const badge =
		layout === 'phone'
			? '<button class="p-ib" type="button" aria-label="2 items ready"><svg width="16" height="16" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2"/></svg><span>2</span></button>'
			: '<span class="chip">2 items ready</span>';
	return `<style>
.p-wrap{padding:24px;display:flex;flex-direction:column;gap:20px}
.top{display:flex;align-items:center;gap:12px}
.p-ib{display:inline-flex;align-items:center;gap:4px;min-height:44px;border:0;background:transparent;color:var(--hx-color-text)}
.p-grid{display:grid;grid-template-columns:repeat(${cols},minmax(0,1fr));gap:12px}
.p-tile{aspect-ratio:1/1;padding:14px;border-radius:10px;border:1px solid var(--hx-color-border);background:var(--hx-color-surface-card);display:flex;flex-direction:column;justify-content:space-between}
.p-btn{min-height:44px;padding:0 16px;border-radius:6px;border:1px solid var(--hx-color-border-strong);background:var(--hx-color-primary-fill);color:var(--hx-color-primary-contrast);font:inherit;font-weight:600}
</style>
<div class="p-wrap">
	<header class="top"><h1>${title}</h1>${badge}</header>
	<div class="actions"><button class="p-btn" type="button">Inspect</button></div>
	<div class="p-grid">
		<div class="p-tile"><strong>Harness</strong><span>Active</span></div>
		<div class="p-tile"><strong>Tracker</strong><span>Ready</span></div>
	</div>
	<p class="status">All checks current</p>
</div>`;
}

test(
	'drawer supplies shared Hub shell and canonical logo for ProjectOverviewPage and EntityPage',
	() =>
		withTempDir('design-shell-project-entity-', async (root) => {
			for (const page of ['ProjectOverviewPage', 'EntityPage']) {
				const prompts: { stage: string; prompt: string }[] = [];
				const receipt = await drawPageDesign(
					root,
					page,
					{ goal: `${page} inside shared Hub layout` },
					{
						call: mockDesignTracker().call,
						publisher: mockDesignPublisher,
						compareReferences: false,
						model: async (_cwd, { prompt }) => {
							if (prompt.startsWith('Check the rendered artboards')) {
								prompts.push({ stage: 'review', prompt });
								return { costUsd: 0, data: { findings: [] } };
							}
							const layout = /Draw the (\w+) layout/.exec(prompt)![1];
							prompts.push({ stage: layout, prompt });
							return {
								costUsd: 0,
								data: { title: `${page}: ${layout}`, html: contentOnlyPageHtml(page, layout) }
							};
						}
					}
				);
				expect(receipt.status).toBe('review');
				expect(receipt.checks[0]?.problems).toEqual([]);
				const desktopPrompt = prompts.find((p) => p.stage === 'desktop')!.prompt;
				expect(desktopPrompt).toContain('data-harness-component="sidebar"');
				expect(desktopPrompt).toContain('class="sidebar-logo"');
				expect(prompts.find((p) => p.stage === 'phone')!.prompt).toContain(
					'data-harness-component="phone-tab-bar"'
				);
			}
		}),
	90_000
);
