import { expect, test } from 'vitest';
import {
	expectedShellSelection,
	loadSharedShell,
	renderSharedShell,
	usesHubShell
} from '../../../src/commands/development-tooling/build-command/designSharedShell';
import { shellConsistencyProblems } from '../../../src/commands/development-tooling/build-command/designShellChecks';
import type { HubShellContract } from '../../../src/commands/development-tooling/build-command/designProductRules.types';
import type { BoardSnapshot } from '../../../src/commands/development-tooling/build-command/designSelfCheckDefects.types';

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
		sidebar: { width: 220, height: artboard === 'Desktop' ? 900 : 1194 },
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
		isOverlay: false,
		hasSearch: false,
		hasStatus: false,
		hasLockedCue: false,
		visibleEntryCount: 0,
		personalHandles: [],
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
