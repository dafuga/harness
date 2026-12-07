// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { uiDesignGuide } from '../../../guides/development-tooling/uiDesign';
import { designProductRules } from './designProductRules';
import { runDesignWave } from './designConcurrency';
import { climb } from './designReferenceDrawing';
import { shrunkPictures } from './designReferenceRender';
import { designSplitBudgets } from './designSectionSplit';
import { usesHubShell } from './designSharedShell';
import type { DesignProblem, Rendered, SelfCheckAsk } from './designSelfCheck.types';
import type { BoardSnapshot } from './designSelfCheckDefects.types';

const reviewAnswer = z.object({
	findings: z
		.array(
			z.object({
				artboard: z.enum(['Desktop', 'Tablet', 'Phone']),
				theme: z.enum(['light', 'dark', 'both']),
				problem: z.string().trim().min(1).max(600)
			})
		)
		.max(20)
});

function reviewScopeClauses(target: string, singleBoard?: string) {
	const quietNote =
		'one quiet muted connection/sync status line below the main piece is allowed by ui-design and must never be flagged or moved to the header';
	if (!singleBoard)
		return {
			lead: `Check the rendered artboards of ${target} against the UI design and product rules below.`,
			scopeLead:
				'Compare all three sizes (Desktop, Tablet, Phone) for the same content and structure.',
			chipItem: `(4) inconsistent attention/count chips across sizes (tablet attention chips sit in the top header bar like desktop; phone uses compact icon badges with counts in the top header bar; ${quietNote})`,
			crossSizeClause: ', or search/title/status mismatches across sizes'
		};
	const chipRule =
		singleBoard === 'Phone'
			? `phone uses compact icon badges with counts in the top header bar; ${quietNote}`
			: `attention/count chips sit in the top header bar; ${quietNote}`;
	return {
		lead: `Check the attached ${singleBoard} artboard renders of ${target} against the UI design and product rules below.`,
		scopeLead: `Review ONLY the attached ${singleBoard} pictures (other sizes are reviewed separately; never report missing or unattached artboards or compare against unattached sizes).`,
		chipItem: `(4) attention/count chips or badges in the wrong place (${chipRule})`,
		crossSizeClause: ''
	};
}

function shellReviewClause(isOverlay: boolean, isHubPage: boolean): string {
	if (isOverlay) return '(6) dialog or sheet framing issues';
	if (isHubPage)
		return "(6) app-shell drift from the shared Harness Hub shell (sidebar/logo/phone bottom tab bar, top header bar painted light-blue instead of the cream/dark page canvas, or wrong active nav item for the page; note the shared sidebar and phone bottom tab bar [Home, Tasks 3, Reminders 2, Agents, More] are canonical layout components injected by the tool, so never flag the bottom tab bar's own canonical Tasks/Reminders badges as page defects)";
	return '(6) standalone page framing or navigation issues (this is not a Harness Hub shell page; do not require the Harness Hub sidebar, logo, or phone bottom tab bar)';
}

/** Build the independent vision self-check prompt scoped to the target page type and attached boards. */
export async function reviewPrompt(
	ask: SelfCheckAsk,
	made: Rendered[],
	snapshots: BoardSnapshot[],
	part?: string
) {
	const { root, target, hasReferences } = ask;
	const order = made.map((s, i) => i + 1 + '. ' + s.artboard + ' ' + s.theme).join('; ');
	const boards = [...new Set(made.map((s) => s.artboard))];
	const singleBoard = part || boards.length === 1 ? boards[0] : undefined;
	const isDarkOnly = made.some((s) => s.theme === 'light' && s.darkOnly);
	const isOverlay =
		/(?:Dialog|Sheet|Modal|Drawer|Popover|Overlay)\b/i.test(target) ||
		(snapshots.length > 0 && snapshots.every((s) => s.isOverlay));
	const isHubPage = !isOverlay && usesHubShell(target);
	const productRules = await designProductRules(root, { includeHubShell: isHubPage });
	const themeItem = isDarkOnly
		? '(5) wrong dark theme polarity (this screen is dark-only, so dark light-renders are intentional)'
		: '(5) wrong light/dark theme polarity';
	const shellItem = shellReviewClause(isOverlay, isHubPage);
	const listClause = hasReferences
		? 'layout drift from the reference pictures'
		: 'new collection lists drawn as full-width rows instead of content-height compact tiles unless shipped code or n79x63 overview cards use rows';
	const { lead, scopeLead, chipItem, crossSizeClause } = reviewScopeClauses(target, singleBoard);
	return [
		lead,
		'The attached pictures are, in this order: ' + order + '.',
		`${scopeLead} Report: (1) any designer or explanatory note drawn inside the page frame; (2) any desktop or tablet sidebar shorter than the artboard height; (3) any phone list hiding items without a visible "Show N more" control; ${chipItem}; ${themeItem}; ${shellItem}; (7) ${listClause}, tall tiles with large empty vertical gaps instead of content-height rows, internal/debug jargon (like "Run time not measured"), locked states that still display entry data, type-a-code pairing forms or scan-QR pairing flows (check-only number-match verification and rough sign-in location are fine)${crossSizeClause}; (8) cut-off or overlapping text, contrast failures, horizontal overflow, or empty icon boxes. An empty findings list passes.`,
		uiDesignGuide.summary,
		'Rules:\n- ' + uiDesignGuide.rules.join('\n- '),
		'Product rules:\n- ' + productRules.join('\n- '),
		'Anti-patterns:\n- ' + uiDesignGuide.antiPatterns.join('\n- ')
	].join('\n\n');
}

async function reviewGroup(
	ask: SelfCheckAsk,
	shots: Rendered[],
	snaps: BoardSnapshot[],
	part?: string
) {
	const { session, browser, round } = ask;
	const pictures = shots.map((shot) => ({ ...shot, x: 0, y: 0 }));
	const images = await shrunkPictures(browser, pictures, {
		run: session.run,
		prefix: `check-${round}${part ? '-' + part : ''}`
	});
	const prompt = await reviewPrompt(ask, shots, snaps, part);
	const step = {
		stage: 'review' as const,
		...(part ? { part } : {}),
		prompt,
		images,
		schema: reviewAnswer
	};
	return (await climb(session, step, () => {})).findings;
}

/** A model looks at every render beside `harness info ui-design`, splitting multi-artboard reviews per artboard. */
export async function visionProblems(
	ask: SelfCheckAsk,
	made: Rendered[],
	snapshots: BoardSnapshot[],
	dedupe: (problems: DesignProblem[]) => DesignProblem[]
): Promise<DesignProblem[]> {
	const boardNames = [...new Set(made.map((m) => m.artboard))];
	const split =
		(ask.session.splitSections ?? !ask.session.call) &&
		made.length > designSplitBudgets.maxReviewImagesPerCall &&
		boardNames.length > 1;
	if (!split) return reviewGroup(ask, made, snapshots);
	const groups = await runDesignWave(ask.session, boardNames, (board) =>
		reviewGroup(
			ask,
			made.filter((m) => m.artboard === board),
			snapshots.filter((s) => s.artboard === board),
			board.toLowerCase()
		)
	);
	return dedupe(groups.flat());
}
