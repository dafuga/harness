// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { uiDesignGuide } from '../../../guides/development-tooling/uiDesign';
import type { ArtboardSize, CanvasBoard } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import { listDesigns } from '../../planning-collaboration/design-command/listDesigns';
import { chipConsistencyProblems } from './designChipChecks';
import { crossSizeContentProblems, noteProblems, phoneListProblems, sidebarProblems } from './designCrossSizeCheck';
import { designProductRules, hubShellContract } from './designProductRules';
import type { HubShellContract } from './designProductRules.types';
import { climb } from './designReferenceDrawing';
import { designSplitBudgets } from './designSectionSplit';
import { shrunkPictures, withArtboardPage } from './designReferenceRender';
import { findCards, findDesignerNotes, findSidebar } from './designSelfCheckDefects';
import { findCodeInputs, findHeaderMeta, findStatusChips, findTopIconBadges } from './designSelfCheckHeader';
import { findContentParityExtras } from './designSelfCheckContent';
import { findShellMeta, measureRenderLuma } from './designSelfCheckShell';
import { themeProblems } from './designRenderTheme';
import { productRuleProblems } from './designShellAndRuleChecks';
import { shellConsistencyProblems } from './designShellChecks';
import { findTopHeaderBox, shellPixelProblems } from './designShellPixelCheck';
import type { BoardSnapshot } from './designSelfCheckDefects.types';
import type { CheckRound, DesignProblem, Rendered, SelfCheckAsk } from './designSelfCheck.types';

const themes = ['light', 'dark'] as const;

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

/** What `harness design list` reports against the canvas: a passing design has none. */
function listProblems({ service, canvas }: SelfCheckAsk): DesignProblem[] {
	const rows = JSON.parse(listDesigns(service, canvas, true)) as {
		file: string;
		problems: string[];
	}[];
	return rows.flatMap((row) =>
		row.problems.map((problem) => ({ artboard: row.file.replace(/\.html$/, ''), problem }))
	);
}

/** One PNG per artboard and theme, plus structural snapshots on light, using one browser. */
async function inspectArtboard(
	page: Parameters<Parameters<typeof withArtboardPage>[2]>[0],
	artboard: string,
	size: ArtboardSize
): Promise<BoardSnapshot> {
	const [notes, sidebar, cards, header, chips, badges, shell, extras, codeInputs, topHeader] =
		await Promise.all([
			findDesignerNotes(page),
			findSidebar(page),
			findCards(page),
			findHeaderMeta(page),
			findStatusChips(page),
			findTopIconBadges(page),
			findShellMeta(page, size.height),
			findContentParityExtras(page),
			findCodeInputs(page),
			findTopHeaderBox(page)
		]);
	return {
		artboard,
		...size,
		notes,
		sidebar,
		cards,
		...header,
		statusChips: chips,
		topIconBadges: badges,
		...shell,
		...extras,
		...topHeader,
		codeInputs
	};
}

async function renderThemes({ browser }: SelfCheckAsk, boards: CanvasBoard[], out: string) {
	await mkdir(out, { recursive: true });
	const made: Rendered[] = [];
	const snapshots: BoardSnapshot[] = [];
	for (const board of boards)
		for (const theme of themes) {
			const name = board.file.replace(/\.html$/, '');
			const size = { width: board.width, height: board.height };
			const path = join(out, name + '.' + theme + '.png');
			const { bytes, luma } = await withArtboardPage(
				browser,
				{ html: board.html, size, theme },
				async (p) => {
					if (theme === 'light') snapshots.push(await inspectArtboard(p, name, size));
					const png = await p.screenshot();
					return { bytes: png, luma: await measureRenderLuma(p, png) };
				}
			);
			await writeFile(path, bytes);
			const sha256 = createHash('sha256').update(bytes).digest('hex');
			made.push({ ...size, artboard: name, theme, path, bytes, sha256, ...luma });
		}
	return { made, snapshots };
}

/** Each problem once, in the order found: one artboard, theme and sentence is one line of the fix list. */
function uniqueProblems(problems: DesignProblem[]): DesignProblem[] {
	const seen = new Set<string>();
	return problems.filter((p) => {
		const key = `${p.artboard}\0${p.theme ?? ''}\0${p.problem}`;
		return !seen.has(key) && Boolean(seen.add(key));
	});
}

function structuralProblems(
	snapshots: BoardSnapshot[],
	ask: SelfCheckAsk,
	shell: HubShellContract
): DesignProblem[] {
	const all = [
		...noteProblems(snapshots),
		...sidebarProblems(snapshots),
		...phoneListProblems(snapshots),
		...chipConsistencyProblems(snapshots),
		...crossSizeContentProblems(snapshots),
		...shellConsistencyProblems(snapshots, ask.target, shell),
		...productRuleProblems(snapshots, Boolean(ask.hasReferences), ask.target)
	];
	return uniqueProblems(all);
}

function reviewScopeClauses(target: string, singleBoard?: string) {
	if (!singleBoard)
		return {
			lead: `Check the rendered artboards of ${target} against the UI design and product rules below.`,
			scopeLead: 'Compare all three sizes (Desktop, Tablet, Phone) for the same content and structure.',
			chipItem:
				'(4) inconsistent status/attention chips across sizes (tablet chips must sit in the top header bar like desktop; phone uses compact icon badges with counts in the top header bar)',
			crossSizeClause: ', or search/title/status mismatches across sizes'
		};
	const chipRule =
		singleBoard === 'Phone'
			? 'phone uses compact icon badges with counts in the top header bar'
			: 'chips must sit in the top header bar';
	return {
		lead: `Check the attached ${singleBoard} artboard renders of ${target} against the UI design and product rules below.`,
		scopeLead: `Review ONLY the attached ${singleBoard} pictures (other sizes are reviewed separately; never report missing or unattached artboards or compare against unattached sizes).`,
		chipItem: `(4) status/attention chips or badges in the wrong place (${chipRule})`,
		crossSizeClause: ''
	};
}

async function reviewPrompt(
	ask: SelfCheckAsk,
	made: Rendered[],
	snapshots: BoardSnapshot[],
	part?: string
) {
	const { root, target, hasReferences } = ask;
	const order = made.map((s, i) => i + 1 + '. ' + s.artboard + ' ' + s.theme).join('; ');
	const boards = [...new Set(made.map((s) => s.artboard))];
	const singleBoard = part || boards.length === 1 ? boards[0] : undefined;
	const productRules = await designProductRules(root);
	const isDarkOnly = made.some((s) => s.theme === 'light' && s.darkOnly);
	const isOverlay =
		/(?:Dialog|Sheet|Modal|Drawer|Popover|Overlay)\b/i.test(target) ||
		(snapshots.length > 0 && snapshots.every((s) => s.isOverlay));
	const themeItem = isDarkOnly
		? '(5) wrong dark theme polarity (this screen is dark-only, so dark light-renders are intentional)'
		: '(5) wrong light/dark theme polarity';
	const shellItem = isOverlay
		? '(6) dialog or sheet framing issues'
		: '(6) app-shell drift from the shared Harness Hub shell (sidebar/logo/phone bottom tab bar, top header bar painted light-blue instead of the cream/dark page canvas, or wrong active nav item for the page)';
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

async function reviewGroup(ask: SelfCheckAsk, shots: Rendered[], snaps: BoardSnapshot[], part?: string) {
	const { session, browser, round } = ask;
	const pictures = shots.map((shot) => ({ ...shot, x: 0, y: 0 }));
	const images = await shrunkPictures(browser, pictures, { run: session.run, prefix: `check-${round}${part ? '-' + part : ''}` });
	const prompt = await reviewPrompt(ask, shots, snaps, part);
	const step = { stage: 'review' as const, ...(part ? { part } : {}), prompt, images, schema: reviewAnswer };
	return (await climb(session, step, () => {})).findings;
}

/** A model looks at every render beside `harness info ui-design`, splitting multi-artboard reviews per artboard. */
async function visionProblems(ask: SelfCheckAsk, made: Rendered[], snapshots: BoardSnapshot[]): Promise<DesignProblem[]> {
	const boardNames = [...new Set(made.map((m) => m.artboard))];
	const split = (ask.session.splitSections ?? !ask.session.call) && made.length > designSplitBudgets.maxReviewImagesPerCall && boardNames.length > 1;
	if (!split) return reviewGroup(ask, made, snapshots);
	const all: DesignProblem[] = [];
	for (const board of boardNames)
		all.push(...(await reviewGroup(ask, made.filter((m) => m.artboard === board), snapshots.filter((s) => s.artboard === board), board.toLowerCase())));
	return uniqueProblems(all);
}

/**
 * The check a drawing passes before anyone is asked: no `harness design list` problem, both themes
 * drawn, and nothing the code checks or a vision review of the renders find. The review runs every
 * round, also when a code check found a problem, so one fix list holds both. It is a fresh call
 * that sees only the rules and the renders, never the drawing prompt, the last artboard or the
 * earlier fix feedback, so the model that drew the design is not its own grader. A canvas with an
 * unreadable artboard has nothing to render and returns its list problems alone.
 */
export async function selfCheck(ask: SelfCheckAsk): Promise<CheckRound> {
	const { service, root, canvas, session, round } = ask;
	const listed = listProblems(ask);
	const { boards } = service.read(canvas);
	if (listed.length && boards.some((board) => !board.html))
		return { round, problems: listed, pictures: [] };
	const { made, snapshots } = await renderThemes(ask, boards, join(session.run, 'render-' + round));
	const shell = await hubShellContract(root);
	const code = [
		...listed,
		...themeProblems(made),
		...structuralProblems(snapshots, ask, shell),
		...(await shellPixelProblems(ask, made, snapshots))
	];
	const reviewed = await visionProblems(ask, made, snapshots);
	return { round, problems: uniqueProblems([...code, ...reviewed]), pictures: made.map((shot) => shot.path) };
}
