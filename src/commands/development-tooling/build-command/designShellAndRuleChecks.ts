// @harness-uid u_kw7hf3onif
import type { HubShellContract } from './designProductRules.types';
import type { DesignProblem } from './designSelfCheck.types';
import type { BoardSnapshot } from './designSelfCheckDefects.types';

const issue = (artboard: string, problem: string, theme?: string): DesignProblem => ({
	artboard,
	...(theme ? { theme } : {}),
	problem
});

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

const isHubAppPage = (target: string, snapshots: BoardSnapshot[]) =>
	!/(?:Dialog|Sheet|Modal|Drawer|Popover|Overlay)\b/i.test(target) &&
	!/\bGame/i.test(target) &&
	!(snapshots.length > 0 && snapshots.every((s) => s.isOverlay)) &&
	(/\b(?:Hub|Vault|Tracker|Private|Lists|Reminders|Tasks|Plans|Scheduled|ConnectDevice|Xfeed)\b/i.test(
		target
	) ||
		snapshots.some((s) => Boolean(s.sidebar) || s.navItems.length > 0 || s.tabItems.length > 0));

/** Compare Desktop/Tablet sidebar and Phone bottom tab bar against the shared Harness Hub shell. */
export function shellConsistencyProblems(
	snapshots: BoardSnapshot[],
	target: string,
	shell: HubShellContract
): DesignProblem[] {
	if (!isHubAppPage(target, snapshots)) return [];
	const wideProblems = snapshots
		.filter((s) => s.artboard === 'Desktop' || s.artboard === 'Tablet')
		.flatMap((board) => boardShellProblems(board, shell));
	const phone = snapshots.find((s) => s.artboard === 'Phone');
	const phoneProblems = phone ? phoneTabProblems(phone, shell) : [];
	return [...wideProblems, ...phoneProblems];
}

function boardShellProblems(board: BoardSnapshot, shell: HubShellContract): DesignProblem[] {
	const missing = shell.sidebarItems.map(norm).filter((item) => !board.navItems.includes(item));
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
	if (board.brand && !norm(board.brand).includes(norm(shell.brand)))
		problems.push(
			issue(
				board.artboard,
				`${board.artboard} uses wrong app brand "${board.brand}" instead of "${shell.brand}".`
			)
		);
	if (missing.length)
		problems.push(
			issue(
				board.artboard,
				`${board.artboard} sidebar drifts from the shared ${shell.brand} shell (missing: ${missing.join(', ')}).`
			)
		);
	return problems;
}

function phoneTabProblems(phone: BoardSnapshot, shell: HubShellContract): DesignProblem[] {
	const missingTabs = shell.phoneTabs.map(norm).filter((tab) => !phone.tabItems.includes(tab));
	return phone.tabItems.length < 4 || missingTabs.length
		? [
				issue(
					'Phone',
					`Phone bottom tab bar drifts from the shared ${shell.brand} tabs (${shell.phoneTabs.join(', ')}).`
				)
			]
		: [];
}

/** Catch full-width row lists instead of rule 7 square tiles, search/status drift, locked contradiction, and product rule violations. */
export function productRuleProblems(
	snapshots: BoardSnapshot[],
	hasReferences: boolean
): DesignProblem[] {
	const desktop = snapshots.find((s) => s.artboard === 'Desktop');
	const singleBoard = snapshots.flatMap((board) => [
		...(!hasReferences ? rowListGridProblems(board, desktop) : []),
		...(isLockedContradiction(board)
			? [
					issue(
						board.artboard,
						`${board.artboard} shows a Locked state while still displaying saved entry rows.`
					)
				]
			: []),
		...contentRuleProblems(board)
	]);
	const parity = desktop
		? snapshots.filter((s) => s !== desktop).flatMap((b) => boardParityProblems(desktop, b))
		: [];
	return [...singleBoard, ...parity];
}

const isFullWidthRowList = (l: BoardSnapshot['lists'][number], artboardWidth: number) =>
	l.itemCount >= 3 &&
	l.columns === 1 &&
	l.avgWidth >= Math.max(480, Math.round(artboardWidth * 0.48)) &&
	l.avgHeight > 0 &&
	l.avgWidth / l.avgHeight >= 3.2 &&
	!l.hasActionButtons;

function rowListGridProblems(board: BoardSnapshot, desktop?: BoardSnapshot): DesignProblem[] {
	if (board.artboard !== 'Desktop' && board.artboard !== 'Tablet') return [];
	if (
		board.artboard === 'Tablet' &&
		desktop &&
		(desktop.cards.length >= 2 || desktop.lists.some((l) => l.columns === 1 && l.itemCount >= 3)) &&
		!desktop.lists.some((l) => isFullWidthRowList(l, desktop.width))
	)
		return [];
	const rowList = board.lists.find((l) => isFullWidthRowList(l, board.width));
	return rowList
		? [
				issue(
					board.artboard,
					`${board.artboard} draws a list as full-width single-column rows (${rowList.avgWidth}x${rowList.avgHeight}px) instead of compact square tiles in a multi-column grid (rule 7).`
				)
			]
		: [];
}

function boardParityProblems(desktop: BoardSnapshot, board: BoardSnapshot): DesignProblem[] {
	const problems: DesignProblem[] = [];
	const searchMissing = !board.searchBoxes.length;
	const searchMovedInCard =
		!searchMissing && !desktop.searchBoxes[0]?.inCard && board.searchBoxes[0].inCard;
	if (desktop.searchBoxes.length && (searchMissing || searchMovedInCard))
		problems.push(
			issue(board.artboard, `${board.artboard} search placement differs from desktop.`)
		);
	if (desktop.statusBlocks.length && !board.statusBlocks.length)
		problems.push(
			issue(board.artboard, `${board.artboard} omits the status block shown on desktop.`)
		);
	return problems;
}

function isLockedContradiction(board: BoardSnapshot): boolean {
	const lockedStatus =
		/\b(?:vault\s+locked|currently\s+locked)\b|(?<!\bscreen\s+)\bis\s+locked\b/i.test(
			board.bodyText
		) ||
		board.statusChips.some((c) => norm(c.text) === 'locked') ||
		board.statusBlocks.some((b) => /\blocked\b/i.test(b.text));
	const nonEntryCard = /\b(?:brokers?|unlock|methods?|devices?|sessions?|status)\b/i;
	return lockedStatus && board.cards.some((c) => c.rows.length >= 2 && !nonEntryCard.test(c.title));
}

function contentRuleProblems(board: BoardSnapshot): DesignProblem[] {
	const problems: DesignProblem[] = [];
	const hasTypedCodeInput = (board.codeInputs ?? []).some((label) =>
		/\b(?:pairing|device|link|setup|verification|one-time|pass|pin|\d+-digit)\s*code\b|\bcode\b.*\b(?:device|pairing|link|setup|verification|shown)\b|\b(?:enter|type|input|paste)\b.*\bcode\b|\bone-time-code\b/i.test(
			label
		)
	);
	const hasTypedCodeCopy =
		/(?<!\b(?:never|don'?t|do\s+not)\s+)\b(?:type|enter|input|paste)\s+(?:the\s+|this\s+|that\s+|a\s+|an\s+|your\s+)?(?:\d+-digit\s+)?(?:pairing|setup|link|device|verification)?\s*code\b/i.test(
			board.bodyText
		);
	if (hasTypedCodeInput || hasTypedCodeCopy)
		problems.push(
			issue(
				board.artboard,
				`${board.artboard} draws a forbidden type-the-code pairing form instead of Google sign-in + number-match / Face ID approval.`
			)
		);
	if (
		/\b(?:scan\s+(?:the\s+|a\s+|an\s+|this\s+|that\s+|your\s+|another\s+|any\s+)?qr(?:\s+code)?|pair\s+(?:with|via|by|using)\s+qr(?:\s+code)?|qr\s+code\s+to\s+pair)\b/i.test(
			board.bodyText
		)
	)
		problems.push(
			issue(
				board.artboard,
				`${board.artboard} draws a forbidden QR code pairing flow instead of Google sign-in + number-match / Face ID approval.`
			)
		);
	if (
		/\bdana(?:\.|_)[a-z]+\b|\bd\.fugere\b|\bdfugere\b|\b(?:dan|daniel)\s+fugere\b/i.test(
			board.bodyText
		)
	)
		problems.push(
			issue(
				board.artboard,
				`${board.artboard} uses personal names or handles instead of neutral sample data.`
			)
		);
	return problems;
}
