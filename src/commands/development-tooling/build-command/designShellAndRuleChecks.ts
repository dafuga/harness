// @harness-uid u_kw7hf3onif
import type { DesignProblem } from './designSelfCheck.types';
import type { BoardSnapshot } from './designSelfCheckDefects.types';

const issue = (artboard: string, problem: string, theme?: string): DesignProblem => ({
	artboard,
	...(theme ? { theme } : {}),
	problem
});

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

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
		? snapshots
				.filter((s) => s !== desktop && !(s.isOverlay && !desktop.isOverlay))
				.flatMap((b) => boardParityProblems(desktop, b))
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
