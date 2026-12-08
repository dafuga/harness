// @harness-uid u_kw7hf3onif
import type { Browser, Page } from '@playwright/test';
import { artboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/artboardSize';
import type { ArtboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import { presetSizes, referenceLayouts } from './designReferenceArtboards';
import type { ReferenceLayout } from './designReferenceArtboards.types';
import { withArtboardPage } from './designReferenceRender';
import type { DesignProblem } from './designSelfCheck.types';
import type { BoardSnapshot } from './designSelfCheckDefects.types';

const serifFamilyRe =
	/^(?:serif|times|times new roman|dejavu serif|liberation serif|noto serif|georgia|garamond|cambria)$/i;
const sansFamilyRe =
	/^(?:sans-serif|system-ui|-apple-system|blinkmacsystemfont|segoe ui|roboto|helvetica|helvetica neue|arial|dejavu sans|liberation sans|noto sans|inter|plus jakarta sans)$/i;

const normText = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();

function fontTokens(fontFamily?: string): string[] {
	if (!fontFamily) return [];
	return fontFamily
		.split(',')
		.map((part) => part.trim().replace(/^["']|["']$/g, '').toLowerCase())
		.filter(Boolean);
}

const isSerifStack = (tokens: string[]) => tokens.length > 0 && serifFamilyRe.test(tokens[0]);
const isGenericSansStack = (tokens: string[]) =>
	tokens.length > 0 && tokens.every((token) => sansFamilyRe.test(token));

function feedbackAllowsFontChange(feedback?: string): boolean {
	return Boolean(feedback && /\b(?:font|typeface|serif|sans-serif|monospace)\b/i.test(feedback));
}

function feedbackRemovesLabel(feedback: string | undefined, label: string): boolean {
	if (!feedback) return false;
	const lower = normText(feedback);
	return (
		/\b(?:remove|drop|delete|hide|omit)\b/i.test(lower) && lower.includes(normText(label))
	);
}

function fontChanged(base: BoardSnapshot, current: BoardSnapshot): boolean {
	const baseTokens = fontTokens(base.fontFamily);
	const currTokens = fontTokens(current.fontFamily);
	if (!baseTokens.length || !currTokens.length) return false;
	const baseSerif = isSerifStack(baseTokens);
	const currSerif = isSerifStack(currTokens);
	if (baseSerif !== currSerif) return currSerif;
	if ((current.hasSharedShell && !base.hasSharedShell) || (isGenericSansStack(baseTokens) && isGenericSansStack(currTokens)))
		return false;
	return baseTokens[0] !== currTokens[0];
}

function listCountProblems(base: BoardSnapshot, current: BoardSnapshot): DesignProblem[] {
	const baseCount = Math.max(0, ...base.lists.map((l) => l.itemCount));
	const currCount = Math.max(0, ...current.lists.map((l) => l.itemCount));
	if (baseCount < 2 || currCount >= baseCount) return [];
	return [
		{
			artboard: current.artboard,
			problem: `Redraw dropped list items from the prior design (has ${currCount}, prior had ${baseCount}). Keep all prior items unless the feedback explicitly asks to remove them.`
		}
	];
}

function listLabelProblems(
	base: BoardSnapshot,
	current: BoardSnapshot,
	feedback?: string
): DesignProblem[] {
	const priorLabels = (base.listItemLabels ?? []).filter((label) => label.length >= 3);
	if (priorLabels.length < 2) return [];
	const body = normText(current.bodyText);
	const missing = priorLabels.filter(
		(label) => !body.includes(normText(label)) && !feedbackRemovesLabel(feedback, label)
	);
	if (!missing.length) return [];
	const shown = missing
		.slice(0, 4)
		.map((s) => `"${s}"`)
		.join(', ');
	return [
		{
			artboard: current.artboard,
			problem: `Redraw dropped prior item content (${shown}). Keep the prior design's items and labels unless the feedback asks to change them.`
		}
	];
}

function actionProblems(
	base: BoardSnapshot,
	current: BoardSnapshot,
	feedback?: string
): DesignProblem[] {
	if (!base.actions.length) return [];
	const currSet = new Set(current.actions.map(normText));
	const dropped = base.actions.filter(
		(action) => !currSet.has(normText(action)) && !feedbackRemovesLabel(feedback, action)
	);
	if (!dropped.length) return [];
	const names = dropped.map((action) => `"${action}"`).join(', ');
	return [
		{
			artboard: current.artboard,
			problem: `Redraw dropped action button(s) from the prior design: ${names}. Keep all prior actions unless the feedback explicitly asks to remove them.`
		}
	];
}

/**
 * Compare redrawn artboards against the prior design they replace: fail if list items, prior
 * item labels, action buttons, or the design-system font family were dropped or changed.
 * @pure
 */
export function redrawPreservationProblems(
	current: BoardSnapshot[],
	prior: BoardSnapshot[],
	feedback?: string
): DesignProblem[] {
	const priorByBoard = new Map(prior.map((snap) => [snap.artboard, snap]));
	const problems: DesignProblem[] = [];
	for (const board of current) {
		const base = priorByBoard.get(board.artboard);
		if (!base) continue;
		problems.push(...listCountProblems(base, board));
		problems.push(...listLabelProblems(base, board, feedback));
		problems.push(...actionProblems(base, board, feedback));
		if (!feedbackAllowsFontChange(feedback) && fontChanged(base, board)) {
			problems.push({
				artboard: board.artboard,
				problem: `Redraw changed the font family from "${base.fontFamily}" to "${board.fontFamily}". Keep the prior design's font family.`
			});
		}
	}
	return problems;
}

/** Render each prior artboard in light theme to capture its structural baseline for redraw comparison. */
export async function inspectPriorArtboards(
	browser: Browser,
	priorArtboards: Partial<Record<ReferenceLayout, string>>,
	inspect: (page: Page, artboard: string, size: ArtboardSize) => Promise<BoardSnapshot>
): Promise<BoardSnapshot[]> {
	const snapshots: BoardSnapshot[] = [];
	for (const layout of referenceLayouts) {
		const html = priorArtboards[layout];
		if (!html) continue;
		const artboard = layout[0].toUpperCase() + layout.slice(1);
		const size = artboardSize(html) ?? presetSizes[layout];
		const snap = await withArtboardPage(browser, { html, size, theme: 'light' }, (page) =>
			inspect(page, artboard, size)
		);
		snapshots.push(snap);
	}
	return snapshots;
}

const fullWidthFeedbackRe =
	/\b(?:fill(?:s|ing)?\s+(?:the\s+)?(?:full\s+)?width|full[\s-]width|no\s+inner\s+frame|edge[\s-]to[\s-]edge)\b/i;

/** Apply explicit full-width / no-inner-frame rework feedback to the prior design's sharedCss. */
export function adaptSharedCssForRework(
	sharedCss: string,
	feedback?: string,
	pageClass?: string
): string {
	if (!sharedCss.trim() || !feedback || !fullWidthFeedbackRe.test(feedback)) return sharedCss;
	const primary = pageClass?.trim().split(/\s+/)[0];
	if (!primary) return sharedCss;
	const escaped = primary.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const ruleRe = new RegExp(`(\\.${escaped}(?:\\.[\\w-]+)*\\s*\\{)([^}]*)(\\})`, 'g');
	return sharedCss.replace(ruleRe, (_full, open: string, body: string, close: string) => {
		let next = body
			.replace(/(^|[;\s])max-width\s*:\s*[^;{}]+/gi, '$1max-width: none')
			.replace(/(^|[;\s])margin\s*:\s*0\s+auto\b/gi, '$1margin: 0')
			.replace(/(^|[;\s])min-height\s*:\s*100%(?=\s*[;]|$)/gi, '$1min-height: 100vh');
		if (!/min-height\s*:/i.test(next))
			next = `${next.trimEnd().replace(/;?$/, ';')} min-height: 100vh;`;
		return `${open}${next}${close}`;
	});
}
