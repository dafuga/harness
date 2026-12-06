// @harness-uid u_kw7hf3onif
import type { DesignProblem } from './designSelfCheck.types';
import type { BoardSnapshot } from './designSelfCheckDefects.types';

const issue = (artboard: string, problem: string, theme?: string): DesignProblem => ({
	artboard,
	...(theme ? { theme } : {}),
	problem
});

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

/** Catch full-width row lists instead of rule 7 content-height compact tiles, search/status drift, locked contradiction, and product rule violations. */
export function productRuleProblems(
	snapshots: BoardSnapshot[],
	hasReferences: boolean,
	target = ''
): DesignProblem[] {
	const desktop = snapshots.find((s) => s.artboard === 'Desktop');
	const singleBoard = snapshots.flatMap((board) => [
		...(!hasReferences ? rowListGridProblems(board, desktop) : []),
		...tileGapProblems(board),
		...narrowPhoneTileProblems(board),
		...(isLockedContradiction(board)
			? [
					issue(
						board.artboard,
						`${board.artboard} shows a Locked state while still displaying saved entry rows.`
					)
				]
			: []),
		...contentRuleProblems(board, target)
	]);
	const parity = desktop
		? snapshots.filter((s) => s !== desktop).flatMap((b) => boardParityProblems(desktop, b))
		: [];
	return [...singleBoard, ...parity];
}

const isRowList = (
	l: BoardSnapshot['lists'][number],
	artboardWidth: number,
	isPhone: boolean,
	desktopHasGrid: boolean
) =>
	l.columns === 1 &&
	!l.hasActionButtons &&
	l.avgHeight > 0 &&
	(isPhone
		? l.itemCount >= 2 &&
			l.avgWidth >= Math.round(artboardWidth * 0.52) &&
			(desktopHasGrid || l.avgWidth / l.avgHeight >= 2.0)
		: l.itemCount >= 3 &&
			l.avgWidth >= Math.max(480, Math.round(artboardWidth * 0.48)) &&
			l.avgWidth / l.avgHeight >= 2.2);

function allowsDetailRows(board: BoardSnapshot, desktop?: BoardSnapshot): boolean {
	if (board.artboard === 'Desktop' || !desktop) return false;
	const hasRows = desktop.lists.some((l) => isRowList(l, desktop.width, false, false));
	const hasGrid = desktop.lists.some((l) => l.columns >= 2);
	if (hasRows || hasGrid) return false;
	const hasDetail = desktop.lists.some((l) => l.columns === 1 && l.itemCount >= 2);
	return desktop.cards.length >= 2 || hasDetail;
}

function rowListGridProblems(board: BoardSnapshot, desktop?: BoardSnapshot): DesignProblem[] {
	if (allowsDetailRows(board, desktop)) return [];
	const desktopHasGrid = Boolean(desktop?.lists.some((l) => l.columns >= 2));
	const rowList = board.lists.find((l) =>
		isRowList(l, board.width, board.artboard === 'Phone', desktopHasGrid)
	);
	return rowList
		? [
				issue(
					board.artboard,
					`${board.artboard} draws a list as full-width single-column rows (${rowList.avgWidth}x${rowList.avgHeight}px) instead of content-height compact tiles in a multi-column grid (rule 7).`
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

const maxTileEmptyGapPx = 80;
const minTileEmptyRatioGapPx = 60;
const maxTileEmptyRatio = 0.35;
const minPhoneTileWidthPx = 140;

const alwaysBannedPhrases: [RegExp, string][] = [
	[/\brun\s*time\s+not\s+measured\b/i, 'Run time not measured'],
	[
		/\b(?:render|load|build|response|exec(?:ution)?)\s*time\s+not\s+measured\b/i,
		'internal timing not measured'
	],
	[
		/\b(?:debug\s+(?:info|mode|output)|stack\s*trace|heap\s+size|memory\s+rss)\b/i,
		'debug/telemetry jargon'
	],
	[/\b(?:lorem\s+ipsum|placeholder\s+text|todo\s*:|fixme\s*:)\b/i, 'placeholder/TODO text']
];

const nonExplorerBannedPhrases: [RegExp, string][] = [
	[/\bnot\s+measured\b/i, 'not measured'],
	[/(?<!\blast\s+backup:?\s+)\bnot\s+recorded\b/i, 'not recorded']
];

function tileGapProblems(board: BoardSnapshot): DesignProblem[] {
	const worst = (board.tileGaps ?? [])
		.filter(
			(g) =>
				g.emptyGap >= maxTileEmptyGapPx ||
				(g.emptyGap >= minTileEmptyRatioGapPx && g.emptyGap / g.tileHeight >= maxTileEmptyRatio)
		)
		.sort((a, b) => b.emptyGap - a.emptyGap)[0];
	if (!worst) return [];
	return [
		issue(
			board.artboard,
			`${board.artboard} tile has ${worst.emptyGap}px empty vertical gap inside a ${worst.tileWidth}x${worst.tileHeight}px tile; size tiles to content with content-height rows instead of forcing tall fixed/square heights.`
		)
	];
}

function narrowPhoneTileProblems(board: BoardSnapshot): DesignProblem[] {
	if (board.artboard !== 'Phone' && board.width > 480) return [];
	const worst = (board.narrowTiles ?? [])
		.filter((t) => t.tileWidth < minPhoneTileWidthPx)
		.sort((a, b) => a.tileWidth - b.tileWidth)[0];
	if (!worst) return [];
	return [
		issue(
			board.artboard,
			`${board.artboard} draws narrow ${worst.tileWidth}x${worst.tileHeight}px tiles (${worst.columns} columns in a ${worst.containerWidth}px container); size phone tile grids to full width (2 columns with minmax(0, 1fr)) so tiles are at least ${minPhoneTileWidthPx}px wide.`
		)
	];
}

function internalJargonProblems(board: BoardSnapshot, target: string): DesignProblem[] {
	const isExplorer = /^(?:the page\s+)?(?:Entity|Catalog|Explorer|Revision)/i.test(target);
	const patterns = isExplorer
		? alwaysBannedPhrases
		: [...alwaysBannedPhrases, ...nonExplorerBannedPhrases];
	const hit = patterns.find(([re]) => re.test(board.bodyText));
	if (!hit) return [];
	return [
		issue(
			board.artboard,
			`${board.artboard} contains internal/debug jargon ("${hit[1]}"); replace with plain user-facing product copy.`
		)
	];
}

function contentRuleProblems(board: BoardSnapshot, target: string): DesignProblem[] {
	const problems: DesignProblem[] = [...internalJargonProblems(board, target)];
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
	if (/\bdana(?:\.|_)[a-z]+\b|\bd\.fugere\b|\bdfugere\b|\b(?:dan|daniel)\s+fugere\b/i.test(board.bodyText))
		problems.push(issue(board.artboard, `${board.artboard} uses personal names or handles instead of neutral sample data.`));
	const overdue =
		/\boverdue(?:\s+by)?\s+\d+\s*(?:s|sec(?:ond)?s?|m|min(?:ute)?s?|h|hr(?:s)?|hour(?:s)?|d|day(?:s)?|w|wk(?:s)?|week(?:s)?)\b|\b\d+\s*(?:s|sec(?:ond)?s?|m|min(?:ute)?s?|h|hr(?:s)?|hour(?:s)?|d|day(?:s)?|w|wk(?:s)?|week(?:s)?)\s+overdue\b/i.exec(
			board.bodyText
		);
	if (overdue)
		problems.push(
			issue(board.artboard, `${board.artboard} uses overdue duration copy ("${overdue[0]}"); use "Due now" instead of "overdue Nh" (design-patterns rule 5).`)
		);
	return problems;
}
