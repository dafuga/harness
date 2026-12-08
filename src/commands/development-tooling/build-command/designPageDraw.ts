// @harness-uid u_kw7hf3onif
import { existsSync } from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import { DesignCanvasService } from '../../../services/planning-collaboration/design-canvas-service/DesignCanvasService';
import {
	designsRoot,
	isCanvasName
} from '../../../../packages/reports/src/utils/planning-collaboration/canvasManifest';
import { drawRounds } from './designDrawRounds';
import { runFolders } from './designFromReferences';
import { checkPageBeforeDraw } from './designPageInventory';
import { rungsFrom } from './designReferenceDrawing';
import { openFailureItem, postBudgetStop, postDesignReview } from './designReviewPost';
import { drawnCanvasName } from './drawnDesignApproval';
import { findReviewFeedback } from './reviewFeedback';
import { findPinnedDesignReview, reRenderSharedShell } from './designShellReRender';
import type { DrawSession } from './designReferenceDrawing.types';
import type {
	DesignRework,
	DrawAdapters,
	DrawnPage,
	PageDesignReceipt,
	PageDrawOptions,
	PageRun
} from './designPageDraw.types';

/** The most one page's drawing may spend unless asked otherwise. */
const pageBudgetUsd = 2;

function designBudget(given: string | undefined) {
	const budget = Number(given ?? pageBudgetUsd);
	if (!Number.isFinite(budget) || budget <= 0)
		throw new ExpectedCliError('Design budget must be positive.');
	return budget;
}

/** A redraw of a page whose own canvas is committed goes beside it; a rework stays on its canvas. */
function canvasFor(root: string, name: string, reviewedCanvas?: string) {
	const own = drawnCanvasName(name);
	const canvas =
		reviewedCanvas ?? (existsSync(join(root, designsRoot, own)) ? own + '-redraw' : own);
	// A pinned design is read back by a canvas name that starts with a letter.
	if (!/^[A-Za-z][A-Za-z0-9 _-]*$/.test(name) || !isCanvasName(canvas))
		throw new ExpectedCliError('A page to draw is a short name of letters, digits and dashes.');
	return canvas;
}

async function resolveRework(
	name: string,
	options: PageDrawOptions,
	call: DrawAdapters['call']
): Promise<DesignRework | undefined> {
	if (options.shellOnly) {
		const pinned = await findPinnedDesignReview(call, name, options.from);
		if (pinned) return { ...pinned, feedback: '' };
		return options.from ? { item: options.from, feedback: '' } : undefined;
	}
	const review = await findReviewFeedback(call, { kind: 'design', name, itemId: options.from });
	if (options.feedback !== undefined) {
		const pinned = review?.canvas
			? review
			: await findPinnedDesignReview(call, name, options.from);
		return {
			...(pinned
				? { item: pinned.item, canvas: pinned.canvas, previousCommit: pinned.previousCommit }
				: {}),
			feedback: options.feedback
		};
	}
	return review;
}

/** Draw and self-check in a run folder, whose own `designs/` holds the canvas until published. */
async function drawn(run: PageRun): Promise<DrawnPage> {
	if (run.options.shellOnly) return reRenderSharedShell(run);
	const { root, name, options, adapters, session, canvas, rework } = run;
	const rounds = await drawRounds({
		root,
		canvasRoot: session.run,
		canvas,
		name,
		target: 'the page ' + name,
		compare: adapters.compareReferences ?? true,
		session,
		sources: { root, name, options, call: adapters.call, rework }
	});
	return { ...rounds, costUsd: session.attempts.reduce((sum, a) => sum + a.costUsd, 0) };
}

const spent = ({ session }: PageRun, { costUsd, checks }: DrawnPage) =>
	`${checks.length} self-checks | USD ${costUsd.toFixed(4)} of ${session.budget} | run ${session.run}`;

/** A passing design is published and asked for review; a budget stop asks CoS; any other opens one small item. */
async function conclude(run: PageRun, made: DrawnPage) {
	if (run.options.publish === false) return {};
	const { name, options, adapters, session, canvas } = run;
	if (made.budgetExceeded) {
		const note = `design page ${name} stopped at spend cap: ${made.reason?.slice(0, 1500)} | ${spent(run, made)}`;
		return {
			failure: await postBudgetStop(adapters.call, {
				name,
				item: options.from,
				budgetUsd: session.budget,
				costUsd: made.costUsd,
				note
			})
		};
	}
	if (made.reason) {
		const note = `design page ${name} did not pass: ${made.reason.slice(0, 1500)} | ${spent(run, made)}`;
		return { failure: await openFailureItem(adapters.call, name, note) };
	}
	const source = await adapters.publisher.publish(session.run, canvas, {
		parent: run.rework?.previousCommit
	});
	const note = `design page ${name} passed its self-check | branch ${source.branch} | ${spent(run, made)}`;
	const shown = new DesignCanvasService(session.run).read(canvas);
	const ask = { name, item: run.rework?.item ?? options.from, canvas: shown, source, note };
	return { review: await postDesignReview(adapters.call, ask) };
}

function receipt(run: PageRun, made: DrawnPage): PageDesignReceipt {
	const { root, name, adapters, session, canvas } = run;
	const told = (path: string) => relative(root, path);
	return {
		mode: 'design',
		...(adapters.mock ? { mock: adapters.mock } : {}),
		status: made.reason ? 'blocked' : 'review',
		page: name,
		canvas,
		run: told(session.run),
		budgetUsd: session.budget,
		costUsd: made.costUsd,
		attempts: session.attempts,
		references: made.sources.pictures.map(({ path, sha256 }) => ({ path, sha256 })),
		artboards: made.artboards,
		pictures: (made.checks.at(-1)?.pictures ?? []).map(told),
		...(made.checks.at(-1)?.sheet ? { sheet: told(made.checks.at(-1)!.sheet!) } : {}),
		checks: made.checks,
		fixRounds: Math.max(0, made.checks.length - 1),
		reason: made.reason
	};
}

const save = (session: DrawSession, kept: PageDesignReceipt) =>
	writeFile(join(session.run, 'run.json'), JSON.stringify(kept, null, 2) + '\n');

function preflightBlockedReceipt(
	name: string,
	flagged: { canvas: string; reasons: string[] },
	budget: number,
	mock?: string
): PageDesignReceipt {
	return {
		mode: 'design',
		...(mock ? { mock } : {}),
		status: 'blocked',
		page: name,
		canvas: flagged.canvas,
		run: '',
		budgetUsd: budget,
		costUsd: 0,
		attempts: [],
		references: [],
		artboards: [],
		pictures: [],
		checks: [],
		fixRounds: 0,
		reason: flagged.reasons.join(' ')
	};
}

/**
 * Draw a page's desktop, tablet and phone artboards unattended: draw, self-check, correct at most
 * twice, then ask for review of the pushed canvas, or open one small item when it never passed.
 */
export async function drawPageDesign(
	root: string,
	name: string,
	options: PageDrawOptions,
	adapters: DrawAdapters
): Promise<PageDesignReceipt> {
	const budget = designBudget(options.budgetUsd);
	if (options.model) rungsFrom(options.model, 'desktop');
	const flagged = await checkPageBeforeDraw(root, name, { goal: options.goal });
	if (flagged) return preflightBlockedReceipt(name, flagged, budget, adapters.mock);
	const rework =
		options.publish === false && !options.feedback && !options.from
			? undefined
			: await resolveRework(name, options, adapters.call);
	const canvas = canvasFor(root, name, rework?.canvas);
	if (options.publish !== false) await adapters.publisher.preflight();
	const folders = await runFolders(root, name);
	const session: DrawSession = {
		...folders,
		budget,
		...(options.model ? { model: options.model } : {}),
		attempts: [],
		call: adapters.model,
		parallelCalls: !adapters.model
	};
	const run = { root, name, options, adapters, session, canvas, rework };
	try {
		const made = await drawn(run);
		const kept = receipt(run, made);
		// Written before the tracker is told, so a refused ask still leaves what was paid for.
		await save(session, kept);
		const done = { ...kept, ...(await conclude(run, made)) };
		await save(session, done);
		return done;
	} finally {
		await rm(folders.cwd, { recursive: true, force: true });
	}
}
