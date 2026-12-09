// @harness-uid u_kw7hf3onif
import { ExpectedCliError } from '../../../core/errors';
import { DesignCanvasService } from '../../../services/planning-collaboration/design-canvas-service/DesignCanvasService';
import { loadChromium } from '../../../services/planning-collaboration/design-canvas-service/loadChromium';
import { closeChromium } from '../../../services/planning-collaboration/design-canvas-service/closeChromium';
import { drawSources } from './designDrawSources';
import { runDesignWave } from './designConcurrency';
import { boardName, drawLayout, saveArtboards } from './designFromReferences';
import { measuredBoxesSummary } from './designOverlaySkeleton';
import { referenceLayouts } from './designReferenceArtboards';
import { extractPageContent } from './designSharedShell';
import { DesignBudgetExceededError } from './designReferenceDrawing';
import { selfCheck } from './designSelfCheck';
import type { Drawn, DrawTools } from './designFromReferences.types';
import type { DrawRounds, RoundsAsk, RoundsState } from './designDrawRounds.types';
import type { DesignProblem } from './designSelfCheck.types';

/** A design is corrected at most this many times before a person hears it failed. */
export const maxFixRounds = 2;

/** The correction of one layout: what the check found, measured boxes, and the last drawing. */
function correction(state: RoundsState, layout: keyof Drawn, problems: DesignProblem[]) {
	const found = problems.map((p) => '- ' + (p.theme ? p.theme + ' theme: ' : '') + p.problem);
	const hasShell = Boolean(state.sources.sharedShell);
	const prev = hasShell ? extractPageContent(state.drawn[layout]!.html) : state.drawn[layout]!.html;
	const snap = state.checks.at(-1)?.snapshots?.find((s) => s.artboard === boardName(layout));
	const measured = measuredBoxesSummary(snap);
	return [
		'A self-check of your last artboard found these problems; correct each and keep the rest:',
		found.join('\n'),
		...(measured ? [measured] : []),
		'Your last ' +
			(hasShell ? 'page content (to sit inside .hub-shell-content)' : 'artboard') +
			':\n' +
			prev
	].join('\n\n');
}

/** With no external reference pictures (or on approved redraw), later layouts take content from desktop. */
export function layoutBrief(state: RoundsState, layout: keyof Drawn): string {
	const { sources, drawn } = state;
	const externalRefs =
		sources.pictures.length > 0 && !sources.hasRework && !sources.fromApprovedRedraw;
	if (externalRefs || layout === 'desktop' || !drawn.desktop) return sources.brief;
	const same =
		layout === 'tablet'
			? 'Keep the exact content, list structure (tiles stay tiles, rows stay rows), selected-item detail panel/card, colour tokens, type, full-height sidebar and top-bar status chips of this desktop artboard (never move chips to the bottom or draw designer/explanatory notes):'
			: 'Keep the exact content, list structure (tiles stay 2-column content-height tiles, overview card rows stay rows), selected-item detail card/sheet (never drop selected-entry detail fields or actions shown on desktop), colour tokens and type of this desktop artboard; show desktop top-bar status chips as compact icon badges in the top header bar, never hide list items without a visible "Show N more" control, and never draw designer/explanatory notes:';
	const desktopHtml = sources.sharedShell
		? extractPageContent(drawn.desktop.html)
		: drawn.desktop.html;
	return [sources.brief, same, desktopHtml].join('\n\n');
}

const existingContent = (
	reworkHtml: RoundsState['sources']['reworkHtml'],
	layout: keyof Drawn,
	sharedShell: RoundsState['sources']['sharedShell'],
	own: DesignProblem[] | undefined
) => {
	const raw = own ? undefined : reworkHtml?.[layout];
	return raw && sharedShell ? extractPageContent(raw) : raw;
};

/**
 * Whether to enforce pixel-fill reference comparison for this draw. Reworks and --redraw runs
 * against saved approved artboards may legitimately change shared-shell or scrim palette fills,
 * while explicit --reference PNGs still compare surface fills.
 * @pure
 */
export function shouldCompareReference(
	compare: boolean,
	sources: Pick<RoundsState['sources'], 'hasRework' | 'fromApprovedRedraw'>
): boolean {
	return compare && !sources.hasRework && !sources.fromApprovedRedraw;
}

async function drawOneLayout(
	ask: RoundsAsk,
	tools: DrawTools,
	state: RoundsState,
	layout: (typeof referenceLayouts)[number]
) {
	const problems = state.checks.at(-1)?.problems;
	const own = problems?.filter((p) => p.artboard === boardName(layout));
	if (own && !own.length) return;
	const fix = own && correction(state, layout, own);
	const { root, target, compare } = ask;
	const brief = layoutBrief(state, layout);
	const { pictures, reworkHtml, reworkFeedback, sharedShell } = state.sources;
	const existingHtml = existingContent(reworkHtml, layout, sharedShell, own);
	state.drawn[layout] = await drawLayout(
		{
			root,
			target,
			layout,
			pictures,
			brief,
			compare: shouldCompareReference(compare, state.sources),
			fix,
			existingHtml,
			reworkFeedback,
			sharedShell
		},
		tools
	);
}

/** Draw desktop first so tablet and phone inherit its structure, then draw tablet and phone in parallel. */
async function draw(ask: RoundsAsk, tools: DrawTools, state: RoundsState) {
	await drawOneLayout(ask, tools, state, 'desktop');
	const rest = referenceLayouts.filter((layout) => layout !== 'desktop');
	await runDesignWave(tools.session, rest, (layout) => drawOneLayout(ask, tools, state, layout));
}

async function checkedRounds(ask: RoundsAsk, tools: DrawTools, state: RoundsState) {
	const { root, canvasRoot, canvas, name, target } = ask;
	for (let round = 0; ; round++) {
		await draw(ask, tools, state);
		state.artboards = saveArtboards({ root, canvasRoot }, { canvas, name }, state.drawn);
		const service = new DesignCanvasService(canvasRoot);
		const check = await selfCheck({
			...tools,
			root,
			service,
			canvas,
			target,
			round,
			hasReferences:
				(ask.sources.options.reference?.length ?? 0) > 0 || Boolean(ask.sources.options.redraw),
			priorArtboards: state.sources.reworkHtml,
			reworkFeedback: state.sources.reworkFeedback
		});
		state.checks.push(check);
		if (!check.problems.length || round === maxFixRounds) return;
	}
}

/**
 * Draw and self-check until the design passes or its fix rounds are spent. One browser stays open
 * until the last model call ends: a provider request made after a browser closed in this process
 * never reaches the provider. A refusal midway is kept as the reason the run did not pass.
 */
export async function drawRounds(ask: RoundsAsk): Promise<DrawRounds> {
	const browser = await (await loadChromium(ask.root)).launch();
	try {
		const sources = await drawSources(ask.sources, browser, ask.session.run);
		const state: RoundsState = { sources, drawn: {}, artboards: [], checks: [] };
		const stopped = await refusal(() =>
			checkedRounds(ask, { session: ask.session, browser }, state)
		);
		return {
			...state,
			reason: stopped?.reason ?? unmet(state),
			...(stopped?.budgetExceeded ? { budgetExceeded: true } : {})
		};
	} finally {
		await closeChromium(browser);
	}
}

async function refusal(run: () => Promise<void>) {
	try {
		await run();
		return undefined;
	} catch (error) {
		if (!(error instanceof ExpectedCliError)) throw error;
		return {
			reason: error.message,
			budgetExceeded: error instanceof DesignBudgetExceededError
		};
	}
}

function unmet({ checks }: RoundsState) {
	const left = checks.at(-1)?.problems ?? [];
	if (!left.length) return undefined;
	const told = left.map((p) => p.artboard + ': ' + p.problem).join(' | ');
	return `The self-check still fails after ${maxFixRounds} fix rounds. ${told}`;
}
