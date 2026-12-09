// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type {
	ArtboardSize,
	CanvasBoard
} from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import { listDesigns } from '../../planning-collaboration/design-command/listDesigns';
import { chipConsistencyProblems } from './designChipChecks';
import {
	crossSizeContentProblems,
	noteProblems,
	phoneListProblems,
	sidebarProblems
} from './designCrossSizeCheck';
import { hubShellContract } from './designProductRules';
import type { HubShellContract } from './designProductRules.types';
import { inspectPriorArtboards, redrawPreservationProblems } from './designRedrawCheck';
import { withArtboardPage } from './designReferenceRender';
import { findCards, findDesignerNotes, findSidebar } from './designSelfCheckDefects';
import {
	findCodeInputs,
	findHeaderMeta,
	findStatusChips,
	findTopIconBadges
} from './designSelfCheckHeader';
import { findContentParityExtras } from './designSelfCheckContent';
import { findScaleMetrics } from './designScaleChecks';
import { visionProblems } from './designSelfCheckReview';
import { findShellMeta, measureRenderLuma } from './designSelfCheckShell';
import { designSheetFileName, renderDesignSheet } from './designSheetRender';
import { themeProblems } from './designRenderTheme';
import { productRuleProblems } from './designShellAndRuleChecks';
import { shellConsistencyProblems } from './designShellChecks';
import { findTopHeaderBox, shellPixelProblems } from './designShellPixelCheck';
import type { BoardSnapshot } from './designSelfCheckDefects.types';
import type { CheckRound, DesignProblem, Rendered, SelfCheckAsk } from './designSelfCheck.types';

const themes = ['light', 'dark'] as const;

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
	const [
		notes,
		sidebar,
		cards,
		header,
		chips,
		badges,
		shell,
		extras,
		scale,
		codeInputs,
		topHeader
	] = await Promise.all([
		findDesignerNotes(page),
		findSidebar(page),
		findCards(page),
		findHeaderMeta(page),
		findStatusChips(page),
		findTopIconBadges(page),
		findShellMeta(page, size.height),
		findContentParityExtras(page),
		findScaleMetrics(page),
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
		...scale,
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
	const sheet = await renderDesignSheet(
		ask.browser,
		ask.target.replace(/^the page\s+/i, ''),
		made,
		join(session.run, designSheetFileName)
	);
	const shell = await hubShellContract(root);
	const priorSnapshots = ask.priorArtboards
		? await inspectPriorArtboards(ask.browser, ask.priorArtboards, inspectArtboard)
		: [];
	const code = [
		...listed,
		...themeProblems(made),
		...structuralProblems(snapshots, ask, shell),
		...redrawPreservationProblems(snapshots, priorSnapshots, ask.reworkFeedback),
		...(await shellPixelProblems(ask, made, snapshots))
	];
	const reviewed = await visionProblems(ask, made, snapshots, uniqueProblems);
	return {
		round,
		problems: uniqueProblems([...code, ...reviewed]),
		pictures: made.map((shot) => shot.path),
		...(sheet ? { sheet } : {}),
		snapshots
	};
}
