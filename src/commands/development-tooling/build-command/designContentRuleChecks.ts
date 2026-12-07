// @harness-uid u_kw7hf3onif
import type { DesignProblem } from './designSelfCheck.types';
import type { BoardSnapshot } from './designSelfCheckDefects.types';

const issue = (artboard: string, problem: string, theme?: string): DesignProblem => ({
	artboard,
	...(theme ? { theme } : {}),
	problem
});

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
	[/\b(?:lorem\s+ipsum|placeholder\s+text)\b|\b(?:todo|fixme)\s*:/i, 'placeholder/TODO text']
];

const typedCodeInputRe =
	/\b(?:pairing|device|link|setup|verification|one-time|pass|pin|\d+-digit)\s*code\b|\bcode\b.*\b(?:device|pairing|link|setup|verification|shown)\b|\b(?:enter|type|input|paste)\b.*\bcode\b|\bone-time-code\b/i;
const typedCodeCopyRe =
	/(?<!\b(?:never|don'?t|do\s+not)\s+)\b(?:type|enter|input|paste)\s+(?:the\s+|this\s+|that\s+|a\s+|an\s+|your\s+)?(?:\d+-digit\s+)?(?:pairing|setup|link|device|verification)?\s*code\b/i;
const qrPairingRe =
	/\b(?:scan\s+(?:the\s+|a\s+|an\s+|this\s+|that\s+|your\s+|another\s+|any\s+)?qr(?:\s+code)?|pair\s+(?:with|via|by|using)\s+qr(?:\s+code)?|qr\s+code\s+to\s+pair)\b/i;
const personalHandleRe =
	/\bdana(?:\.|_)[a-z]+\b|\bd\.fugere\b|\bdfugere\b|\b(?:dan|daniel)\s+fugere\b/i;
const overdueCopyRe =
	/\boverdue(?:\s+by)?\s+\d+\s*(?:s|sec(?:ond)?s?|m|min(?:ute)?s?|h|hr(?:s)?|hour(?:s)?|d|day(?:s)?|w|wk(?:s)?|week(?:s)?)\b|\b\d+\s*(?:s|sec(?:ond)?s?|m|min(?:ute)?s?|h|hr(?:s)?|hour(?:s)?|d|day(?:s)?|w|wk(?:s)?|week(?:s)?)\s+overdue\b/i;

function internalJargonProblems(board: BoardSnapshot): DesignProblem[] {
	const hit = alwaysBannedPhrases.find(([re]) => re.test(board.bodyText));
	if (!hit) return [];
	return [
		issue(
			board.artboard,
			`${board.artboard} contains internal/debug jargon ("${hit[1]}"); replace with plain user-facing product copy.`
		)
	];
}

/** Deterministic checks for banned internal jargon, pairing anti-patterns, personal handles, and overdue copy. */
export function contentRuleProblems(board: BoardSnapshot): DesignProblem[] {
	const problems: DesignProblem[] = [...internalJargonProblems(board)];
	const hasTypedCodeInput = (board.codeInputs ?? []).some((label) => typedCodeInputRe.test(label));
	if (hasTypedCodeInput || typedCodeCopyRe.test(board.bodyText))
		problems.push(
			issue(
				board.artboard,
				`${board.artboard} draws a forbidden type-the-code pairing form instead of Google sign-in + number-match / Face ID approval.`
			)
		);
	if (qrPairingRe.test(board.bodyText))
		problems.push(
			issue(
				board.artboard,
				`${board.artboard} draws a forbidden QR code pairing flow instead of Google sign-in + number-match / Face ID approval.`
			)
		);
	const personal = personalHandleRe.exec(board.bodyText);
	if (personal)
		problems.push(
			issue(
				board.artboard,
				`${board.artboard} uses personal names or handles ("${personal[0]}") instead of neutral sample data.`
			)
		);
	const overdue = overdueCopyRe.exec(board.bodyText);
	if (overdue)
		problems.push(
			issue(
				board.artboard,
				`${board.artboard} uses overdue duration copy ("${overdue[0]}"); use "Due now" instead of "overdue Nh" (design-patterns rule 5).`
			)
		);
	return problems;
}
