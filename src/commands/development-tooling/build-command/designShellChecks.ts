// @harness-uid u_kw7hf3onif
import type { HubShellContract } from './designProductRules.types';
import type { DesignProblem } from './designSelfCheck.types';
import type { BoardSnapshot } from './designSelfCheckDefects.types';
import { expectedShellSelection, isNonShellTarget, usesHubShell } from './designSharedShell';

const issue = (artboard: string, problem: string, theme?: string): DesignProblem => ({
	artboard,
	...(theme ? { theme } : {}),
	problem
});

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

const isHubAppPage = (target: string, snapshots: BoardSnapshot[]) =>
	!isNonShellTarget(target) &&
	!(snapshots.length > 0 && snapshots.every((s) => s.isOverlay)) &&
	(usesHubShell(target) ||
		snapshots.some((s) => Boolean(s.sidebar) || s.navItems.length > 0 || s.tabItems.length > 0));

/** Compare Desktop/Tablet sidebar and Phone bottom tab bar against the shared Harness Hub shell. */
export function shellConsistencyProblems(
	snapshots: BoardSnapshot[],
	target: string,
	shell: HubShellContract
): DesignProblem[] {
	if (!isHubAppPage(target, snapshots)) return [];
	const wideBoards = snapshots.filter((s) => s.artboard === 'Desktop' || s.artboard === 'Tablet');
	const wideProblems = wideBoards.flatMap((board) => boardShellProblems(board, shell, target));
	const activeWide = wideBoards
		.map((b) => (b.activeNavItems.length === 1 ? b.activeNavItems[0] : undefined))
		.filter((v): v is string => Boolean(v));
	if (activeWide.length === 2 && activeWide[0] !== activeWide[1]) {
		wideProblems.push(
			issue(
				'Tablet',
				`Tablet active sidebar item "${activeWide[1]}" differs from desktop "${activeWide[0]}".`
			)
		);
	}
	const phone = snapshots.find((s) => s.artboard === 'Phone');
	const phoneProblems = phone ? phoneTabProblems(phone, shell, target, activeWide[0]) : [];
	return [...wideProblems, ...phoneProblems];
}

function navItemListProblems(board: BoardSnapshot, shell: HubShellContract): DesignProblem[] {
	const want = shell.sidebarItems.map(norm);
	const missing = want.filter((item) => !board.navItems.includes(item));
	const extra = board.navItems.filter((item) => !want.includes(item));
	if (missing.length || extra.length) {
		const parts = [
			missing.length ? `missing: ${missing.join(', ')}` : '',
			extra.length ? `extra: ${extra.join(', ')}` : ''
		].filter(Boolean);
		return [
			issue(
				board.artboard,
				`${board.artboard} sidebar drifts from the shared ${shell.brand} shell (${parts.join('; ')}).`
			)
		];
	}
	if (board.navItems.length !== want.length || board.navItems.some((item, i) => item !== want[i])) {
		return [
			issue(
				board.artboard,
				`${board.artboard} sidebar nav order (${board.navItems.join(', ')}) differs from the shared ${shell.brand} order (${shell.sidebarItems.join(', ')}).`
			)
		];
	}
	return [];
}

function activeSelectionProblem(spec: {
	artboard: string;
	kind: 'sidebar nav item' | 'bottom tab';
	activeItems: string[];
	expected?: string;
	requireMapped?: boolean;
}): DesignProblem[] {
	const { artboard, kind, activeItems, expected, requireMapped } = spec;
	if (activeItems.length !== 1) {
		return [
			issue(
				artboard,
				`${artboard} ${kind === 'sidebar nav item' ? 'sidebar' : 'bottom tab bar'} must highlight exactly 1 active ${kind === 'sidebar nav item' ? 'nav item' : 'tab'} (found ${activeItems.length}).`
			)
		];
	}
	if (!expected && requireMapped) {
		return [
			issue(
				artboard,
				`${artboard} active ${kind} "${activeItems[0]}" has no Hub app-map entry; map the page under its parent section instead of defaulting to Home.`
			)
		];
	}
	if (expected && activeItems[0] !== expected) {
		return [
			issue(
				artboard,
				`${artboard} active ${kind} "${activeItems[0]}" does not match expected "${expected}".`
			)
		];
	}
	return [];
}

function boardShellProblems(
	board: BoardSnapshot,
	shell: HubShellContract,
	target: string
): DesignProblem[] {
	const want = shell.sidebarItems.map(norm);
	const missing = want.filter((item) => !board.navItems.includes(item));
	if (
		!board.sidebar ||
		(board.topNavItems.length > 0 && (missing.length > 0 || board.navItems.length < 4))
	)
		return [
			issue(
				board.artboard,
				`${board.artboard} does not use the shared ${shell.brand} left sidebar layout.`
			)
		];
	const problems: DesignProblem[] = [];
	if (!board.brand || !norm(board.brand).includes(norm(shell.brand)))
		problems.push(
			issue(
				board.artboard,
				`${board.artboard} uses wrong app brand "${board.brand ?? ''}" instead of "${shell.brand}".`
			)
		);
	if (board.brandLogo !== 'shared')
		problems.push(
			issue(
				board.artboard,
				`${board.artboard} uses a non-shared logo (${board.brandLogo ?? 'missing'}) instead of the shared ${shell.brand} logo.`
			)
		);
	problems.push(
		...navItemListProblems(board, shell),
		...activeSelectionProblem({
			artboard: board.artboard,
			kind: 'sidebar nav item',
			activeItems: board.activeNavItems,
			expected: expectedShellSelection(target).sidebar,
			requireMapped: usesHubShell(target)
		})
	);
	return problems;
}

const inferredPhoneTab = (desktopActive?: string): string | undefined => {
	if (!desktopActive) return undefined;
	return ['home', 'tasks', 'reminders', 'agents'].includes(desktopActive) ? desktopActive : 'more';
};

function phoneBrandProblems(phone: BoardSnapshot, shell: HubShellContract): DesignProblem[] {
	const problems: DesignProblem[] = [];
	if (phone.brandLogo === 'custom' || phone.brandLogo === 'empty')
		problems.push(
			issue(
				'Phone',
				`Phone uses a non-shared logo (${phone.brandLogo}) instead of the shared ${shell.brand} logo.`
			)
		);
	if (phone.brand && /^(?:hub|harness\s+(?!hub\b).+)$/i.test(norm(phone.brand)))
		problems.push(
			issue('Phone', `Phone uses wrong app brand "${phone.brand}" instead of "${shell.brand}".`)
		);
	return problems;
}

function phoneTabOrderProblems(phone: BoardSnapshot, shell: HubShellContract): DesignProblem[] {
	const wantTabs = shell.phoneTabs.map(norm);
	const missingTabs = wantTabs.filter((tab) => !phone.tabItems.includes(tab));
	const extraTabs = phone.tabItems.filter((tab) => !wantTabs.includes(tab));
	if (phone.tabItems.length < 4 || missingTabs.length || extraTabs.length) {
		return [
			issue(
				'Phone',
				`Phone bottom tab bar drifts from the shared ${shell.brand} tabs (${shell.phoneTabs.join(', ')}).`
			)
		];
	}
	if (
		phone.tabItems.length !== wantTabs.length ||
		phone.tabItems.some((tab, i) => tab !== wantTabs[i])
	) {
		return [
			issue(
				'Phone',
				`Phone bottom tab bar order (${phone.tabItems.join(', ')}) differs from the shared ${shell.brand} tabs (${shell.phoneTabs.join(', ')}).`
			)
		];
	}
	return [];
}

function phoneTabProblems(
	phone: BoardSnapshot,
	shell: HubShellContract,
	target: string,
	desktopActive?: string
): DesignProblem[] {
	const expectedTab = expectedShellSelection(target).phoneTab ?? inferredPhoneTab(desktopActive);
	return [
		...phoneBrandProblems(phone, shell),
		...phoneTabOrderProblems(phone, shell),
		...activeSelectionProblem({
			artboard: 'Phone',
			kind: 'bottom tab',
			activeItems: phone.activeTabItems,
			expected: expectedTab,
			requireMapped: usesHubShell(target)
		})
	];
}
